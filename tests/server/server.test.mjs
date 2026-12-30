// Testa a migração, o controle de acesso e as funções de servidor em um banco
// descartável. Veja o README para rodar. Nunca aponte DATABASE_URL para produção.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { KEYS, startFake } from './fake-supabase.mjs';

const url = process.env.DATABASE_URL || '';
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error('DATABASE_URL precisa ser um banco local descartável.');
const sql = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const MIGRATION = sql('supabase/migrations/20261230120000_reformulacao.sql');
const API = 54410, ADMIN = 54411, SELF = 54412;
const PW = 'senha-de-teste-1';
const ids = {}, before_ = {}; let fake, db, procs = [];
const estado = (extra = {}) => ({ keys: ['2026-11'], months: { '2026-11': { salary: 100, motoReserva: 0, gastos: [{ nome: 'Mercado', cat: 'Alimentação', valor: 10 }], fixos: [], parcelas: [] } }, debts: [], fuelRecords: [], motoUses: [], profile: { nome: 'X' }, ...extra });

const call = async (port, token, body) => { const r = await fetch(`http://127.0.0.1:${port}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
const token = async who => (await fake.login(who + '@teste.com', PW)).token;
const one = async (q, a = []) => (await db.query(q, a)).rows[0];
async function as(role, uid, q, args = []) {
  const c = await db.connect();
  try { await c.query('begin'); await c.query(`set local role ${role}`); await c.query("select set_config('request.jwt.claim.sub',$1,true)", [uid || '']); const r = await c.query(q, args); await c.query('commit'); return r; } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}

before(async () => {
  fake = await startFake(url, API); db = fake.pool;
  await db.query('drop schema if exists auth cascade; drop schema if exists financas_backup cascade; drop schema public cascade; create schema public');
  for (const f of ['tests/server/auth-stub.sql', 'supabase/schema.sql', 'supabase-migration-v1.sql', 'supabase-management-migration.sql']) await db.query(sql(f));
  for (const n of ['master', 'comum', 'motociclista', 'gasolina', 'sair']) ids[n] = (await one('insert into auth.users(email,password) values($1,$2) returning id', [n + '@teste.com', PW])).id;
  await db.query("update profiles set role='master' where email='master@teste.com'");
  // o formulário antigo gravava moto:true para todo mundo
  await db.query(`update profiles set module_access='{"moto":true,"metas":false}' where email='comum@teste.com'`);
  const seed = { comum: estado(), sair: estado(), motociclista: estado({ fuelRecords: [{ id: 'f1', valor: 50 }], profile: { nome: 'M', moto: { modelo: 'Y' } } }), gasolina: estado({ months: { '2026-11': { gastos: [{ cat: 'Moto · Gasolina', valor: 30 }] } } }) };
  for (const [n, s] of Object.entries(seed)) await db.query('insert into user_data(user_id,state) values($1,$2)', [ids[n], s]);
  await db.query("insert into education_posts(author_id,title) values($1,'Artigo')", [ids.master]);
  before_.hash = (await one('select md5(string_agg(state::text||updated_at,\'|\' order by user_id)) h from user_data')).h;
  await db.query(MIGRATION); await db.query(MIGRATION);
  const env = { ...process.env, SUPABASE_URL: `http://127.0.0.1:${API}`, SUPABASE_SECRET_KEYS: JSON.stringify({ default: KEYS.secret }), SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: KEYS.public }) };
  for (const [name, port] of [['admin-users', ADMIN], ['delete-account', SELF]]) {
    const p = spawn(process.env.DENO || 'deno', ['run', '-A', '--no-lock', '--node-modules-dir=none', '--no-config', new URL('../../supabase/functions/' + name + '/index.ts', import.meta.url).pathname], { env: { ...env, DENO_SERVE_ADDRESS: 'tcp:127.0.0.1:' + port }, stdio: ['ignore', 'pipe', 'pipe'] });
    p.log = ''; p.stdout.on('data', d => p.log += d); p.stderr.on('data', d => p.log += d); procs.push(p);
    for (let i = 0; ; i++) { try { await fetch(`http://127.0.0.1:${port}`, { method: 'OPTIONS' }); break; } catch { if (i > 200) throw new Error(p.log); await new Promise(r => setTimeout(r, 300)); } }
  }
});
after(async () => { procs.forEach(p => p.kill()); await fake.close(); });

test('migração: não altera nenhum dado financeiro e guarda cópia', async () => {
  assert.equal((await one('select md5(string_agg(state::text||updated_at,\'|\' order by user_id)) h from user_data')).h, before_.hash);
  assert.equal((await one('select count(*)::int n from financas_backup.user_data_20261230 b join user_data d using(user_id) where b.state=d.state')).n, 4);
});
test('migração: moto só fica liberada para quem já usa; outras permissões são mantidas', async () => {
  const get = async n => (await one('select module_access m from profiles where user_id=$1', [ids[n]])).m;
  assert.deepEqual(await get('comum'), { moto: false, metas: false });
  assert.equal((await get('motociclista')).moto, true);
  assert.equal((await get('gasolina')).moto, true);
});
test('moto: servidor ignora registros de quem não tem autorização e salva o resto', async () => {
  const s = estado({ fuelRecords: [{ id: 'x' }], motoUses: [{ id: 'y' }], profile: { nome: 'Novo', moto: { modelo: 'Z' } } }); s.months['2026-11'].motoReserva = 99;
  await as('authenticated', ids.comum, 'update public.user_data set state=$1 where user_id=$2', [s, ids.comum]);
  const { state } = await one('select state from user_data where user_id=$1', [ids.comum]);
  assert.deepEqual([state.fuelRecords, state.motoUses, state.profile, state.months['2026-11'].motoReserva], [[], [], { nome: 'Novo' }, 0]);
  assert.equal(state.months['2026-11'].gastos[0].nome, 'Mercado');
});
test('moto: autorizado grava; ao perder o acesso, os dados ficam guardados', async () => {
  const s = estado({ fuelRecords: [{ id: 'f1' }, { id: 'f2' }], profile: { nome: 'M', moto: { modelo: 'Y' } } }), save = x => as('authenticated', ids.motociclista, 'update public.user_data set state=$1 where user_id=$2', [x, ids.motociclista]);
  const read = async () => (await one('select state from user_data where user_id=$1', [ids.motociclista])).state;
  await save(s); assert.equal((await read()).fuelRecords.length, 2);
  await db.query(`update profiles set module_access=module_access||'{"moto":false}' where user_id=$1`, [ids.motociclista]);
  await save(estado()); const kept = await read();
  assert.equal(kept.fuelRecords.length, 2); assert.equal(kept.profile.moto.modelo, 'Y');
});
test('isolamento: cada pessoa só alcança os próprios dados, inclusive o master', async () => {
  for (const n of ['comum', 'master']) assert.equal((await as('authenticated', ids[n], 'select * from public.user_data where user_id=$1', [ids.motociclista])).rowCount, 0);
  assert.equal((await as('authenticated', ids.comum, 'update public.user_data set updated_at=now() where user_id=$1', [ids.motociclista])).rowCount, 0);
  await assert.rejects(as('anon', null, 'select * from public.user_data'), /permission denied/);
  await assert.rejects(as('authenticated', ids.comum, `update public.profiles set module_access='{"moto":true}' where user_id=$1`, [ids.comum]), /permission denied/);
  await assert.rejects(as('authenticated', ids.comum, "update public.profiles set role='master' where user_id=$1", [ids.comum]), /permission denied/);
  await assert.rejects(as('authenticated', ids.comum, "select public.set_financas_user_role($1,'master')", [ids.comum]), /restrito/);
  await assert.rejects(as('anon', null, 'select public.is_financas_master()'), /permission denied/);
  await assert.rejects(as('authenticated', ids.master, "select public.set_financas_user_role($1,'common')", [ids.master]), /único administrador/);
  await as('authenticated', ids.comum, 'select public.touch_financas_last_seen()');
  assert.equal((await as('authenticated', ids.master, 'select * from public.profiles')).rowCount, 5);
});
test('ADM: recusa quem não é master ou não tem sessão', async () => {
  assert.equal((await call(ADMIN, null, { action: 'delete' })).status, 401);
  assert.equal((await call(ADMIN, 'falso', { action: 'delete' })).status, 401);
  for (const action of ['create', 'update', 'set_password', 'delete']) assert.equal((await call(ADMIN, await token('comum'), { action, user_id: ids.sair, confirm_email: 'sair@teste.com', password: 'outra-senha-9' })).status, 403);
});
test('ADM: cria usuário completo, que consegue entrar', async () => {
  const t = await token('master'), novo = { action: 'create', email: 'Novo@Teste.com', display_name: 'Novo', password: PW, role: 'common', module_access: { metas: false } };
  const r = await call(ADMIN, t, novo); assert.equal(r.success, true, JSON.stringify(r)); ids.novo = r.user_id;
  const p = await one('select * from profiles where user_id=$1', [ids.novo]);
  assert.deepEqual([p.email, p.display_name, p.role, p.module_access.metas, p.module_access.moto, p.module_access.dividas], ['novo@teste.com', 'Novo', 'common', false, false, true]);
  assert.ok(await fake.login('novo@teste.com', PW));
  const dup = await call(ADMIN, t, novo); assert.deepEqual([dup.status, dup.error], [400, 'Já existe uma conta com este e-mail.']);
  assert.equal((await call(ADMIN, t, { ...novo, email: 'b@teste.com', password: 'curta' })).status, 400);
});
test('ADM: se o perfil falhar, a conta não fica pela metade', async () => {
  fake.state.failProfiles = true;
  const r = await call(ADMIN, await token('master'), { action: 'create', email: 'meio@teste.com', display_name: 'Meio', password: PW });
  fake.state.failProfiles = false;
  assert.equal(r.status, 500); assert.equal(await one("select 1 from auth.users where email='meio@teste.com'"), undefined);
});
test('ADM: altera a senha de verdade e não a devolve nem registra', async () => {
  const nova = 'nova-senha-77', r = await call(ADMIN, await token('master'), { action: 'set_password', user_id: ids.novo, password: nova });
  assert.equal(r.success, true); assert.equal(await fake.login('novo@teste.com', PW), null); assert.ok(await fake.login('novo@teste.com', nova));
  assert.ok(!JSON.stringify(r).includes(nova) && !procs.some(p => p.log.includes(nova)));
});
test('ADM: edita dados e libera a moto sem mexer na senha', async () => {
  const r = await call(ADMIN, await token('master'), { action: 'update', user_id: ids.comum, email: 'comum@teste.com', display_name: 'Comum B', role: 'common', module_access: { moto: true } });
  assert.equal(r.success, true); assert.equal((await one('select module_access m from profiles where user_id=$1', [ids.comum])).m.moto, true); assert.ok(await fake.login('comum@teste.com', PW));
});
test('ADM: exclusão exige o e-mail certo, protege o administrador e não deixa órfãos', async () => {
  const t = await token('master'), del = (user_id, confirm_email) => call(ADMIN, t, { action: 'delete', user_id, confirm_email });
  assert.equal((await del(ids.gasolina, 'comum@teste.com')).status, 400);
  assert.equal((await del(ids.master, 'master@teste.com')).status, 400);
  fake.state.failDelete = true; assert.equal((await del(ids.gasolina, 'gasolina@teste.com')).status, 500); fake.state.failDelete = false;
  assert.ok(await one('select 1 from user_data where user_id=$1', [ids.gasolina]));
  assert.equal((await del(ids.gasolina, 'gasolina@teste.com')).success, true);
  for (const x of ['auth.users where id', 'profiles where user_id', 'user_data where user_id', 'financas_backup.user_data_20261230 where user_id', 'financas_backup.profiles_20261230 where user_id']) assert.equal(await one(`select 1 from ${x}=$1`, [ids.gasolina]), undefined, x);
});
test('conta própria: exige confirmação e senha, e só apaga quem pediu', async () => {
  const t = await token('sair'), n = async () => (await one('select count(*)::int n from auth.users')).n, total = await n();
  assert.equal((await call(SELF, null, { password: PW, confirmation: 'EXCLUIR' })).status, 401);
  assert.equal((await call(SELF, t, { password: PW })).status, 400);
  assert.equal((await call(SELF, t, { password: 'errada-123', confirmation: 'EXCLUIR' })).status, 403);
  assert.equal(await n(), total);
  // mesmo mandando o id de outra pessoa, a conta apagada é a do token
  assert.equal((await call(SELF, t, { password: PW, confirmation: 'EXCLUIR', user_id: ids.comum })).success, true);
  assert.equal(await n(), total - 1); assert.ok(await one('select 1 from auth.users where id=$1', [ids.comum]));
  assert.equal(await one('select 1 from user_data where user_id=$1', [ids.sair]), undefined);
  assert.equal((await call(SELF, t, { password: PW, confirmation: 'EXCLUIR' })).status, 401);
  assert.equal((await call(SELF, await token('master'), { password: PW, confirmation: 'EXCLUIR' })).status, 409);
});
test('excluir um administrador mantém os artigos publicados', async () => {
  await db.query('delete from auth.users where id=$1', [ids.master]);
  assert.deepEqual((await one('select title,author_id from education_posts')), { title: 'Artigo', author_id: null });
});
test('rollback: devolve as permissões e retira a trava', async () => {
  await db.query(sql('supabase/rollback/20261230120000_reformulacao.sql'));
  assert.deepEqual((await one('select module_access m from profiles where user_id=$1', [ids.comum])).m, { moto: true, metas: false });
  assert.equal(await one("select 1 from pg_trigger where tgname='financas_guard_moto'"), undefined);
});
