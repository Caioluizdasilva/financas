// Fontes de renda, itens de planos e acesso à Minha Moto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, loadApp } from './load-app.mjs';

const now = '2026-11-06T12:00:00', plain = x => JSON.parse(JSON.stringify(x));
const open = (edit = x => x, access) => { const app = loadApp({ now, access }); app.setState(app.normalize(edit(fixture()) ?? fixture())); return app; };

test('migração da renda: salário e bônus viram fontes e nenhum mês muda de valor', () => {
  const data = fixture(); data.profile = { ...data.profile, bonusBase: 300, pagamento: 'Dia fixo do mês', diaPagamento: 10, contaSalario: 'b1' };
  data.months['2026-10'].salary = 4000; data.months['2026-10'].salaryManual = true; data.months['2026-11'].bonus = 300;
  const app = loadApp({ now }); app.setState(app.normalize(data)); const s = app.getState();
  assert.deepEqual(plain(s.incomeSources.map(x => [x.nome, x.valor, x.modalidade, x.regra, x.dia, x.bancoId])), [['Salário', 5200, 'Mensal', 'Dia fixo do mês', 10, 'b1'], ['Bônus recorrente', 300, 'Mensal', 'Dia fixo do mês', 10, 'b1']]);
  assert.deepEqual(['2026-09', '2026-10', '2026-11'].map(k => s.months[k].salary), [5200, 4000, 5200]);
  assert.equal(app.calc('2026-11').extras, 300, 'o bônus não é contado duas vezes');
  assert.equal(app.incomeTotal('2026-12'), 5500, 'mês novo usa as duas fontes');
  assert.equal(s.profile.salarioBase, 5200, 'o cadastro antigo continua guardado');
  const again = plain(s); assert.deepEqual(plain(app.normalize(plain(s))), again, 'abrir de novo não muda nada');
});
test('alterar uma fonte muda o mês atual e os próximos, nunca os passados nem os manuais', () => {
  const app = open(d => { d.keys.push('2026-12', '2027-01'); d.months['2026-12'] = { gastos: [], fixos: [], parcelas: [] }; d.months['2027-01'] = { salary: 900, salaryManual: true, gastos: [], fixos: [], parcelas: [] }; return d; });
  const s = app.getState(); s.incomeSources[0].valor = 6000; app.refreshIncomeMonths();
  assert.deepEqual(plain(s.keys.map(k => s.months[k].salary)), [5200, 5200, 6000, 6000, 900]);
  assert.equal(app.normalize(plain(s)).months['2026-09'].salary, 5200, 'continua assim ao reabrir');
});
test('cada modalidade calcula o valor do mês', () => {
  const app = open(), v = (x, k = '2026-11') => app.incomeSourceAmount({ valor: 100, ...x }, k);
  assert.equal(v({ modalidade: 'Mensal' }), 100); assert.equal(v({ modalidade: 'Quinzenal' }), 200);
  assert.equal(v({ modalidade: 'Semanal', diaSemana: '0' }), 500, 'novembro/2026 tem 5 domingos'); assert.equal(v({ modalidade: 'Diária', diasMes: 12.5 }), 1250);
  assert.equal(v({ modalidade: 'Recebimento único', data: '2026-11-20' }), 100); assert.equal(v({ modalidade: 'Recebimento único', data: '2026-10-20' }), 0);
  assert.equal(v({ modalidade: 'Mensal', ativo: false }), 0); assert.equal(v({ modalidade: 'Mensal', inicio: '2026-12' }), 0); assert.equal(v({ modalidade: 'Mensal', fim: '2026-10' }), 0);
});
test('calendário: os recebimentos somam o valor do mês', () => {
  const app = open(), s = app.getState();
  s.incomeSources = [{ id: '1', nome: 'Diárias', valor: 100, modalidade: 'Diária', diasMes: 10, regra: 'Último dia útil' }, { id: '2', nome: 'Aulas', valor: 80, modalidade: 'Semanal', diaSemana: '6' }, { id: '3', nome: 'Quinzena', valor: 500, modalidade: 'Quinzenal', dia1: 5, dia2: 20 }, { id: '4', nome: 'Extra', valor: 70, modalidade: 'Recebimento único', data: '2026-11-15' }];
  app.refreshIncomeMonths(); const m = s.months['2026-11']; let sum = 0; for (let d = 1; d <= 30; d++) sum += app.incomeEvents(2026, 10, d, m).reduce((n, e) => n + e.valor, 0);
  assert.equal(sum, 1000 + 320 + 1000 + 70); assert.equal(m.salary, sum);
  m.salary = 1234; m.salaryManual = true; sum = 0; for (let d = 1; d <= 30; d++) sum += app.incomeEvents(2026, 10, d, m).reduce((n, e) => n + e.valor, 0); assert.equal(sum, 1234);
});
test('planos: o valor planejado é da pessoa; os itens só completam quando ele não existe', () => {
  const app = open(), g = { id: 'n', alvo: 5000, itens: [{ valor: 2000 }, { valor: 1200.1 }, { valor: 800 }] };
  assert.equal(app.goalTarget(g), 5000); assert.equal(app.goalItemsSum(g.itens), 4000.1); assert.equal(app.goalTarget({ ...g, alvo: 0 }), 4000.1);
  assert.equal(app.goalTarget({ ...g, itens: [] }), 5000);
});
test('contas novas não recebem dados pessoais de ninguém', () => {
  const app = loadApp({ now }), s = app.normalize({ keys: [], months: {}, debts: [], cats: ['Lazer'], tipos: [], banks: [] });
  assert.equal(s.profile.moto.marca + s.profile.moto.modelo, ''); assert.deepEqual(plain(s.cats), ['Lazer']); assert.equal(s.incomeSources.length, 0);
});
test('categorias da moto: só para autorizados, sem perder as já usadas', () => {
  assert.ok(open(undefined, { moto: true }).getState().cats.includes('Moto · Gasolina'));
  const app = open(d => { d.cats.push('Moto · Gasolina', 'Moto · Reserva'); d.months['2026-11'].gastos.push({ nome: 'Posto', cat: 'Moto · Gasolina', valor: 1 }); return d; }, {});
  assert.deepEqual(plain(app.getState().cats.filter(c => c.startsWith('Moto'))), ['Moto · Gasolina']);
});
