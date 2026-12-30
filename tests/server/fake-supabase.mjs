// Auth e API REST do Supabase simulados sobre um PostgreSQL de verdade. As regras
// (papéis, RLS, gatilhos, chaves estrangeiras) são as do banco; só o HTTP é imitado.
import http from 'node:http';
import pg from 'pg';

export const KEYS = { secret: 'sb_secret_teste', public: 'sb_publishable_teste' };
export async function startFake(connectionString, port) {
  const pool = new pg.Pool({ connectionString });
  const tokens = new Map();
  const state = { failProfiles: false, failDelete: false };
  const user = r => r && { id: r.id, email: r.email, user_metadata: r.raw_user_meta_data, aud: 'authenticated', app_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  const login = async (email, password) => {
    const { rows } = await pool.query('select * from auth.users where email=$1 and password=$2', [email, password]);
    if (!rows[0]) return null;
    const token = 'tk.' + rows[0].id + '.' + tokens.size; tokens.set(token, rows[0].id);
    return { token, user: user(rows[0]) };
  };
  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString() || 'null') : null;
    const url = new URL(req.url, 'http://x'), path = url.pathname, key = req.headers.apikey, bearer = (req.headers.authorization || '').replace('Bearer ', '');
    const send = (status, data, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(data === null ? '' : JSON.stringify(data)); };
    try {
      if (path === '/auth/v1/token') {
        const s = await login(body.email, body.password);
        return s ? send(200, { access_token: s.token, token_type: 'bearer', expires_in: 3600, refresh_token: 'r', user: s.user }) : send(400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      }
      if (path === '/auth/v1/user') {
        const { rows } = await pool.query('select * from auth.users where id=$1', [tokens.get(bearer) || null]);
        return rows[0] ? send(200, user(rows[0])) : send(403, { error_code: 'bad_jwt', msg: 'invalid JWT' });
      }
      if (path.startsWith('/auth/v1/admin/users')) {
        if (key !== KEYS.secret) return send(401, { msg: 'not admin' });
        const id = path.split('/')[5];
        if (req.method === 'POST') {
          const dup = await pool.query('select 1 from auth.users where email=$1', [body.email]);
          if (dup.rowCount) return send(422, { error_code: 'email_exists', msg: 'A user with this email address has already been registered' });
          const { rows } = await pool.query('insert into auth.users(email,password,raw_user_meta_data) values($1,$2,$3) returning *', [body.email, body.password, body.user_metadata || {}]);
          return send(200, user(rows[0]));
        }
        if (req.method === 'PUT') {
          const { rows } = await pool.query('update auth.users set email=coalesce($2,email),password=coalesce($3,password),raw_user_meta_data=coalesce($4,raw_user_meta_data) where id=$1 returning *', [id, body.email ?? null, body.password ?? null, body.user_metadata ?? null]);
          return rows[0] ? send(200, user(rows[0])) : send(404, { error_code: 'user_not_found', msg: 'User not found' });
        }
        if (req.method === 'DELETE') {
          if (state.failDelete) return send(500, { msg: 'Database error deleting user' });
          await pool.query('delete from auth.users where id=$1', [id]); return send(200, {});
        }
        const { rows } = await pool.query('select * from auth.users where id=$1', [id]);
        return rows[0] ? send(200, user(rows[0])) : send(404, { error_code: 'user_not_found', msg: 'User not found' });
      }
      const table = path.match(/^\/rest\/v1\/(profiles|user_data)$/)?.[1];
      if (table) {
        if (key !== KEYS.secret) return send(401, { message: 'chave' });
        if (state.failProfiles && table === 'profiles' && req.method === 'POST') return send(500, { code: 'XX000', message: 'falha simulada' });
        const filters = [...url.searchParams].filter(([, v]) => v.startsWith('eq.')), args = filters.map(([, v]) => v.slice(3));
        const where = filters.length ? ' where ' + filters.map(([c], i) => `${c}=$${i + 1}`).join(' and ') : '';
        const c = await pool.connect();
        try {
          await c.query('begin; set local role service_role');
          let rows;
          if (req.method === 'POST') {
            const cols = Object.keys(body), set = cols.filter(x => x !== 'user_id').map(x => `${x}=excluded.${x}`).join(',');
            rows = (await c.query(`insert into public.${table}(${cols}) values(${cols.map((_, i) => '$' + (i + 1))}) on conflict(user_id) do update set ${set} returning *`, Object.values(body))).rows;
          } else rows = (await c.query(req.method === 'DELETE' ? `delete from public.${table}${where} returning *` : `select * from public.${table}${where}`, args)).rows;
          await c.query('commit');
          if (req.method === 'HEAD') return send(200, null, { 'content-range': `*/${rows.length}` });
          if (/object/.test(req.headers.accept || '')) return rows.length === 1 ? send(200, rows[0]) : send(406, { code: 'PGRST116', message: 'rows', details: 'The result contains 0 rows' });
          return send(200, rows);
        } catch (e) { await c.query('rollback'); return send(400, { code: e.code, message: e.message }); } finally { c.release(); }
      }
      send(404, { msg: 'rota ' + path });
    } catch (e) { send(500, { msg: e.message }); }
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  return { pool, login, state, close: async () => { server.close(); server.closeAllConnections(); await pool.end(); } };
}
