// Testes automáticos (rodam no GitHub a cada alteração, ou com "npm test").
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as calc from './calc.js';
import * as dados from './dados.js';
import { parseResult, pickResult } from './resultado.js';
import { parseAnswer, readReceipt } from './ia.js';
import { buildReport, buildPoolReport, buildResultReport } from './relatorio.js';
import { toWinAnsi, fitText, textWidth } from './pdf.js';

const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const fakeStorage = (init = {}, limit = Infinity) => {
  const m = new Map(Object.entries(init));
  return { getItem: k => m.has(k) ? m.get(k) : null, removeItem: k => m.delete(k),
    setItem(k, v) { if (v.length > limit) throw new Error('cheio'); m.set(k, v); }, m };
};
const load = (saved, limit) => {
  const st = fakeStorage(saved === undefined ? {} : { [dados.STORAGE_KEY]: typeof saved === 'string' ? saved : JSON.stringify(saved) }, limit);
  const store = dados.createStore(st);
  store.load();
  return { st, store, state: store.state };
};
const ticket = (o = {}) => ({ id: 'a', label: 'A', group: 'pessoal', numbers: [1, 2, 3, 4, 5, 6], createdAt: 1, ...o });

// ---------- Cálculo ----------
test('premiação de 6 a 12 dezenas confere com a contagem jogo a jogo', () => {
  const combos = (a, k) => k === 0 ? [[]] : a.flatMap((x, i) => combos(a.slice(i + 1), k - 1).map(r => [x, ...r]));
  for (let size = 6; size <= 12; size++) for (let h = 0; h <= 6; h++) {
    const nums = [...[1, 2, 3, 4, 5, 6].slice(0, h), ...Array.from({ length: size - h }, (_, i) => 20 + i)];
    const c = { 4: 0, 5: 0, 6: 0 };
    combos(nums, 6).forEach(g => { const k = g.filter(x => x <= 6).length; if (k > 3) c[k]++; });
    const e = calc.evaluateNumbers(nums, new Set([1, 2, 3, 4, 5, 6]));
    assert.deepEqual([e.megas, e.quinas, e.quadras], [c[6], c[5], c[4]], `${size} dezenas, ${h} acertos`);
  }
});
test('validação recusa repetido, fora da faixa e quantidade errada', () => {
  const v = s => calc.validateNumbers(calc.parseNumberString(s));
  assert.equal(v('051423384759').valid, true);
  assert.match(v('05 14 23 38 47 59 66').reason, /66/);
  assert.match(v('05 14 23 38 47 59 59').reason, /repetido/);
  assert.match(v('05 14 23').reason, /Tem 3/);
  assert.match(v('00 14 23 38 47 59').reason, /00/);
});
test('sorteio incompleto ou repetido não é tratado como final', () => {
  assert.equal(calc.getDrawStatus(['01', '02', '03', '04', '05', '6']).complete, false);
  assert.equal(calc.getDrawStatus(['01', '01', '03', '04', '05', '06']).error, true);
  assert.equal(calc.getDrawStatus(['01', '02', '03', '04', '05', '06']).complete, true);
});
test('dinheiro: leitura e escrita', () => {
  assert.equal(calc.parseMoney('R$ 15.317.036,35'), 1531703635);
  assert.equal(calc.parseMoney('795,2'), 79520);
  assert.equal(calc.parseMoney('1.234'), 123400);
  assert.equal(calc.parseMoney('12.34'), 1234);
  assert.equal(calc.parseMoney(''), null);
  ['abc', '1,234,5', '-5', '1.23.4'].forEach(x => assert.ok(Number.isNaN(calc.parseMoney(x)), x));
  assert.equal(calc.formatMoney(1531703635), 'R$ 15.317.036,35');
  assert.equal(calc.formatMoney(5), 'R$ 0,05');
});
test('aviso diz qual valor de prêmio falta', () => {
  const won = { megas: 1, quinas: 6, quadras: 0 };
  assert.equal(calc.missingPrizes(won, { 6: 100, 5: null, 4: null }), 'da Quina');
  assert.equal(calc.missingPrizes(won, { 6: null, 5: null, 4: null }), 'da Sena e da Quina');
  assert.equal(calc.missingPrizes({ megas: 1, quinas: 1, quadras: 1 }, { 6: null, 5: null, 4: null }), 'da Sena, da Quina e da Quadra');
  assert.equal(calc.missingPrizes(won, { 6: 100, 5: 0, 4: null }), '');
});
test('rateio nunca perde nem cria centavos', () => {
  assert.deepEqual(calc.splitCents(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(calc.splitCents(100, [0, 0]), [0, 0]);
  for (const [t, w] of [[100000000001, [1, 2, 3, 7]], [1, [5, 5]], [99999999999999, [999, 1, 37]]]) {
    assert.equal(calc.splitCents(t, w).reduce((a, b) => a + b), t);
  }
});
test('bolão: custo, pagamentos e prêmio', () => {
  const people = [{ id: '1', name: 'Ana', quotas: 2, paid: true }, { id: '2', name: 'Bia', quotas: 1, paid: false }];
  const draw = ['01', '02', '03', '04', '05', '06'];
  const run = (over, prizes) => calc.poolSummary({ people, totalCents: null, onlyPaid: false, ...over }, [[1, 2, 3, 4, 50, 51, 52]], draw, prizes);
  let r = run({}, { 6: null, 5: null, 4: 10000 });
  assert.equal(r.costCents, 4200);
  assert.deepEqual(r.rows.map(x => x.owesCents), [2800, 1400]);
  assert.equal(r.paidCents, 2800);
  assert.equal(r.prizeCents, 30000);
  assert.deepEqual(r.rows.map(x => x.shareCents), [20000, 10000]);
  r = run({ onlyPaid: true, totalCents: 5000 }, { 6: null, 5: null, 4: 10000 });
  assert.equal(r.costCents, 5000);
  assert.deepEqual(r.rows.map(x => x.shareCents), [30000, 0]);
  assert.equal(run({}, { 6: 1, 5: 1, 4: null }).prizeCents, null, 'valor desconhecido não vira zero');
});

// ---------- Dados ----------
test('dados da versão 1 e 2 são lidos sem perder jogo', () => {
  const v1 = load({ tickets: [ticket({ photo: 'data:image/png;base64,AA' })], drawn: ['01', '', '', '', '', ''], apiKey: 'k', apiModel: 'gemini-2.5-flash' });
  assert.equal(v1.state.tickets.length, 1);
  assert.equal(v1.state.tickets[0].photo, 'data:image/png;base64,AA');
  assert.equal(v1.state.contests[0].number, '3100');
  assert.equal(v1.state.contests[0].drawn[0], '01');
  assert.equal(v1.state.apiKey, 'k');
  assert.equal(v1.state.apiModel, dados.GEMINI_MODELS[0]);
  assert.deepEqual(v1.state.groups.map(g => g.id), ['pessoal', 'familia', 'trabalho']);
  const v2 = load({ tickets: [ticket({ photoRef: 0 }), ticket({ id: 'b', photoRef: 0 })], photos: ['data:image/png;base64,BB'], drawn: ['', '', '', '', '', ''] });
  assert.ok(v2.state.tickets.every(t => t.photo === 'data:image/png;base64,BB'));
});
test('gravar e reabrir devolve o mesmo conteúdo', () => {
  const a = load({ tickets: [ticket()] });
  a.store.commit(s => {
    const g = dados.addGroup(s, 'Futebol', '⚽');
    s.tickets.push(ticket({ id: 'z', group: g.id, contestId: s.contests[0].id }));
    a.store.editPool(g.id).people.push({ id: 'p', name: 'Zé', quotas: 3, paid: true });
  });
  const b = dados.createStore(a.st);
  b.load();
  assert.deepEqual(b.state.tickets, a.state.tickets);
  assert.deepEqual(b.state.groups, a.state.groups);
  assert.deepEqual(b.state.contests, a.state.contests);
});
test('memória cheia: desfaz a alteração em vez de fingir que salvou', () => {
  const { store, state } = load({ tickets: [ticket()] }, 10);
  const res = store.commit(s => { s.tickets.push(ticket({ id: 'b' })); s.contests[0].name = 'X'; s.groups.pop(); });
  assert.equal(res.ok, false);
  assert.equal(state.tickets.length, 1);
  assert.equal(state.contests[0].name, 'Mega da Virada');
  assert.equal(state.groups.length, 3);
});
test('duas janelas: a segunda não apaga o que a primeira gravou', () => {
  const a = load({ tickets: [ticket()] });
  const b = dados.createStore(a.st);
  b.load();
  assert.equal(b.commit(s => { s.tickets.push(ticket({ id: 'b' })); }).ok, true);
  assert.equal(a.store.commit(s => { s.tickets.push(ticket({ id: 'c' })); }).conflict, true);
  a.store.load();
  assert.deepEqual(a.state.tickets.map(t => t.id), ['a', 'b']);
  assert.equal(a.store.save().ok, true);
});
test('dezenas digitadas antes do sorteio são teste, inclusive depois da data', () => {
  const c = (o = {}) => ({ date: '2000-01-01', drawn: ['01', '', '', '', '', ''], test: false, ...o });
  assert.equal(calc.isTestDraw(c()), false);
  assert.equal(calc.isTestDraw(c({ test: true })), true);
  assert.equal(calc.isTestDraw(c({ date: '2999-01-01' })), true);
  assert.equal(calc.isTestDraw(c({ date: '2999-01-01', drawn: ['', '', '', '', '', ''] })), false);
  assert.equal(dados.sanitizeContest({ test: true }).test, true);
  assert.equal(calc.isTestDraw(c({ date: '2999-01-01', test: true, confirmed: true })), false);
  assert.equal(dados.sanitizeContest({ confirmed: true }).confirmed, true);
  assert.equal(dados.sanitizeContest({}).confirmed, false, 'dados antigos: não confirmado');
});
test('confirmar resultado: só a partir do dia do sorteio e com 6 dezenas válidas', () => {
  const real = Date.now;
  const can = (time, o = {}) => {
    Date.now = () => new Date(time).getTime();
    try { return calc.canConfirmDraw({ date: '2027-01-01', drawn: ['01', '02', '03', '04', '05', '06'], test: true, confirmed: false, ...o }); } finally { Date.now = real; }
  };
  assert.equal(can('2026-12-31T23:59:00-03:00'), false);
  assert.equal(can('2027-01-01T00:01:00-03:00'), true);
  assert.equal(can('2027-01-01T12:00:00-03:00', { drawn: ['01', '02', '03', '04', '05', ''] }), false);
  assert.equal(can('2027-01-01T12:00:00-03:00', { drawn: ['01', '02', '03', '04', '05', '05'] }), false);
  assert.equal(can('2027-01-01T12:00:00-03:00', { confirmed: true }), false);
});
test('PDF identifica a origem do resultado', () => {
  assert.match(calc.sourceWarning({ source: '' }), /digitado manualmente/);
  assert.match(calc.sourceWarning({ source: 'Fonte: API, não oficial.' }), /não oficial/);
  assert.equal(calc.sourceWarning({ source: 'Fonte: Caixa.' }), '');
  const make = drawn => Buffer.from(buildReport({ contestTitle: 'X', dateText: '', generatedAt: '', warning: 'AVISO', drawn, sections: [{ label: 'A', tickets: [ticket()] }] })).toString('latin1');
  assert.ok(make(['01', '02', '03', '04', '05', '06']).includes('(AVISO) Tj'));
  assert.ok(!make(null).includes('AVISO'), 'sem resultado não há aviso');
});
test('dados danificados: guarda cópia e não sobrescreve', () => {
  const { st, store } = load('{"tickets":[{');
  assert.equal(st.m.get(dados.RECOVERY_KEY), '{"tickets":[{');
  assert.ok(store.problem);
  const part = load({ tickets: [ticket(), { id: 'ruim' }] });
  assert.equal(part.state.tickets.length, 1);
  assert.ok(part.st.m.has(dados.RECOVERY_KEY));
});
test('exemplos saem sem levar jogos reais', () => {
  const { state } = load();
  assert.equal(state.tickets.length, 9);
  state.tickets.push(ticket({ contestId: state.contests[0].id }));
  dados.dropDemo(state);
  assert.deepEqual(state.tickets.map(t => t.id), ['a']);
  assert.deepEqual(state.contests[0].drawn, dados.EMPTY_DRAWN);
});

// ---------- Grupos ----------
test('grupos: criar, recusar repetido e excluir movendo ou apagando jogos', () => {
  const { store, state } = load({ tickets: [ticket(), ticket({ id: 'b', group: 'familia' })], activeGroupLock: 'familia', conferirFilter: 'familia' });
  assert.match(dados.groupNameProblem(state.groups, ' família '), /Já existe/);
  assert.equal(dados.groupNameProblem(state.groups, 'Família', 'familia'), '');
  assert.ok(dados.groupNameProblem(state.groups, '  '));
  const g = dados.addGroup(state, ' Igreja ', '⛪');
  assert.equal(g.label, 'Igreja');
  dados.removeGroup(state, 'familia', g.id);
  assert.equal(state.tickets.find(t => t.id === 'b').group, g.id);
  assert.equal(state.conferirFilter, 'todos');
  assert.ok(state.groups.some(x => x.id === state.activeGroupLock));
  dados.removeGroup(state, g.id, null);
  assert.deepEqual(state.tickets.map(t => t.id), ['a']);
  dados.removeGroup(state, 'trabalho', null);
  assert.throws(() => dados.removeGroup(state, 'pessoal', null));
  assert.equal(store.group('inexistente').id, 'pessoal');
});

// ---------- Backup ----------
test('backup: ida e volta com concurso, grupo e bolão', () => {
  const a = load({ tickets: [ticket()], apiKey: 'segredo' });
  const g = dados.addGroup(a.state, 'Futebol', '⚽');
  a.state.contests.push(dados.newContest({ id: 'c9', number: '3101' }));
  a.state.contests[1].pools[g.id] = { people: [{ id: 'p', name: 'Zé', quotas: 1, paid: false }], totalCents: null, onlyPaid: false };
  a.state.tickets.push(ticket({ id: 'b', group: g.id, contestId: 'c9' }));
  const file = JSON.stringify(dados.buildBackup(a.state));
  assert.ok(!file.includes('segredo'));

  const b = load({ tickets: [ticket({ id: 'outro', label: 'Meu', numbers: [7, 8, 9, 10, 11, 12] })] });
  dados.addGroup(b.state, 'FUTEBOL', '⭐'); // mesmo nome em outro aparelho: não duplica
  assert.equal(dados.mergeBackup(b.state, dados.parseBackup(file)), 2);
  assert.equal(b.state.groups.length, 4);
  const moved = b.state.tickets.find(t => t.id === 'b');
  assert.equal(dados.groupIn(b.state.groups, moved.group).label, 'FUTEBOL');
  assert.equal(b.state.contests.find(c => c.id === moved.contestId).number, '3101');
  assert.equal(b.state.contests.find(c => c.number === '3101').pools[moved.group].people[0].name, 'Zé');
  assert.equal(dados.mergeBackup(b.state, dados.parseBackup(file)), 0, 'juntar de novo não duplica');
  assert.equal(b.state.tickets.length, 3);
});
test('backup antigo (sem concurso) entra no concurso 3100', () => {
  const { state } = load({ tickets: [ticket({ id: 'x', numbers: [7, 8, 9, 10, 11, 12] })] });
  state.contests.push(dados.newContest({ number: '3101' }));
  state.activeContestId = state.contests[1].id;
  dados.mergeBackup(state, dados.parseBackup(JSON.stringify({ version: 1, drawn: [], tickets: [ticket()] })));
  assert.equal(state.tickets.find(t => t.id === 'a').contestId, dados.DEFAULT_CONTEST_ID);
  assert.throws(() => dados.parseBackup('lixo'), /não é um backup/);
});
test('lembrete de backup conta só o que mudou', () => {
  const { state } = load({ tickets: [ticket()] });
  assert.deepEqual(dados.pendingBackup(state), { tickets: 1, pools: false });
  dados.markBackedUp(state);
  assert.deepEqual(dados.pendingBackup(state), { tickets: 0, pools: false });
  state.contests[0].pools.familia = { people: [{ id: 'p', name: 'Zé', quotas: 1, paid: false }], totalCents: null, onlyPaid: false };
  assert.equal(dados.pendingBackup(state).pools, true);
  assert.equal(dados.pendingBackup(load().state).tickets, 0, 'exemplos não contam');
});

test('backup: juntar muitos grupos não perde nenhum ao reabrir', () => {
  const a = load({ tickets: [ticket()] });
  const b = load({ tickets: [] });
  for (let i = 0; i < 15; i++) dados.addGroup(a.state, `A${i}`, '👥');
  for (let i = 0; i < 10; i++) {
    const g = dados.addGroup(b.state, `B${i}`, '👥');
    b.state.tickets.push(ticket({ id: `b${i}`, group: g.id, numbers: [1, 2, 3, 4, 5, 10 + i], contestId: dados.DEFAULT_CONTEST_ID }));
  }
  const file = dados.parseBackup(JSON.stringify(dados.buildBackup(b.state)));
  a.store.commit(s => dados.mergeBackup(s, file));
  const before = a.state.tickets.map(t => a.store.group(t.group).label);
  a.store.load();
  assert.equal(a.state.groups.length, 28);
  assert.deepEqual(a.state.tickets.map(t => a.store.group(t.group).label), before);
});
test('cópia de dados danificados sai sem a chave da IA', () => {
  for (const raw of ['{"apiKey":"AQ.segredo","tickets":[{', '{"tickets":[],"apiKey" : "AIza\\"segredo', '{"apiKey":"segredo']) {
    const out = dados.maskApiKey(raw);
    assert.ok(!out.includes('segredo'), out);
    assert.equal(out.includes('tickets'), raw.includes('tickets'));
  }
});

// ---------- Resultado e IA ----------
test('horário do sorteio em Brasília: Virada e domingo às 11h, demais dias às 21h', () => {
  const iso = d => new Date(calc.drawTime(d)).toISOString();
  assert.equal(iso('2027-01-01'), '2027-01-01T14:00:00.000Z');
  assert.equal(iso('2027-01-03'), '2027-01-03T14:00:00.000Z'); // domingo
  assert.equal(iso('2027-01-05'), '2027-01-06T00:00:00.000Z'); // terça
});
test('IA: troca de modelo sem cota e só esquece o modelo que deixou de existir', async () => {
  const good = { candidates: [{ content: { parts: [{ text: '{"concurso":null,"jogos":[]}' }] } }] };
  const run = async statuses => {
    const real = globalThis.fetch;
    let n = 0;
    globalThis.fetch = async () => { const s = statuses[n++]; return { ok: s === 200, status: s, json: async () => s === 200 ? good : { error: { message: 'x' } } }; };
    try { return { ...(await readReceipt('k', dados.GEMINI_MODELS[0], 'data:,AA')), calls: n }; } catch (e) { return { error: e.message, calls: n }; } finally { globalThis.fetch = real; }
  };
  assert.equal((await run([429, 200])).model, dados.GEMINI_MODELS[0]);
  assert.equal((await run([404, 200])).model, dados.GEMINI_MODELS[1]);
  assert.match((await run([429, 429, 429])).error, /limite de uso/);
  assert.match((await run([404, 429, 404])).error, /limite de uso/);
  assert.deepEqual(await run([403, 200]), { error: 'chave sem permissão para a API do Gemini.', calls: 1 });
});
const caixa = { numero: 3099, dataApuracao: '15/12/2026', listaDezenas: ['28', '30', '33', '43', '51', '57'], listaRateioPremio: [{ faixa: 1, valorPremio: 15317036.35 }, { faixa: 2, valorPremio: 58231.21 }, { faixa: 3, valorPremio: 795.2 }] };
const comunidade = { concurso: 3099, data: '15/12/2026', dezenas: ['28', '30', '33', '43', '51', '57'], premiacoes: caixa.listaRateioPremio };
test('resultado: lê os dois formatos e recusa concurso errado ou incompleto', () => {
  const r = parseResult(caixa, '3099');
  assert.deepEqual(r, parseResult(comunidade, '3099'));
  assert.deepEqual(r.prizes, { 6: 1531703635, 5: 5823121, 4: 79520 });
  assert.equal(r.date, '2026-12-15');
  assert.equal(parseResult(caixa, '3100'), null);
  assert.equal(parseResult({ ...caixa, listaDezenas: ['01'] }, '3099'), null);
  assert.equal(parseResult({ ...caixa, listaDezenas: ['01', '01', '02', '03', '04', '05'] }, '3099'), null);
  assert.equal(parseResult(null, '3099'), null);
});
test('acertadores: lê os dois formatos, soma o prêmio e distingue zero de pendente', () => {
  const faixas = (a, b, c, nome) => [[1, a, 181892881.09], [2, b, 11931.42], [3, c, 216.76]].map(([faixa, n, valorPremio]) => ({ faixa, [nome]: n, valorPremio: n ? valorPremio : 0 }));
  const one = parseResult({ ...caixa, listaRateioPremio: faixas(6, 3921, 308315, 'numeroDeGanhadores') }, '3099');
  const two = parseResult({ ...comunidade, premiacoes: faixas(6, 3921, 308315, 'ganhadores') }, '3099');
  assert.deepEqual(one.winners, { 6: 6, 5: 3921, 4: 308315 });
  assert.deepEqual(two.winners, one.winners);
  const info = calc.contestPrizes(one);
  assert.equal(calc.formatMoney(info.tiers[0].total), 'R$ 1.091.357.286,54');
  assert.equal(calc.formatMoney(info.total), 'R$ 1.204.970.743,76');
  const none = parseResult({ ...caixa, listaRateioPremio: faixas(0, 10, 20, 'numeroDeGanhadores') }, '3099');
  assert.equal(none.winners[6], 0);
  assert.equal(calc.contestPrizes(none).total, 10 * 1193142 + 20 * 21676, 'sem ganhador na Sena o total ainda fecha');
  const pending = parseResult({ ...caixa, listaRateioPremio: faixas(0, 0, 0, 'numeroDeGanhadores') }, '3099');
  assert.deepEqual(pending.winners, { 6: null, 5: null, 4: null });
  assert.equal(calc.contestPrizes(pending), null);
  const mixed = pickResult([{ name: 'Caixa', official: true, result: pending }, { name: 'API', official: false, result: two }]);
  assert.equal(mixed.winners[6], 6);
  assert.deepEqual(dados.sanitizeContest({ winners: { 6: 6, 5: -1, 4: 'x' } }).winners, { 6: 6, 5: null, 4: null });
});
test('resultado: prefere a Caixa e para se as fontes discordarem', () => {
  const a = { name: 'Caixa', official: true, result: parseResult(caixa, '3099') };
  const b = { name: 'API', official: false, result: parseResult(comunidade, '3099') };
  assert.equal(pickResult([b, a]).official, true);
  assert.equal(pickResult([{ ...a, result: null }, b]).official, false);
  assert.equal(pickResult([{ ...a, result: null }]), null);
  assert.throws(() => pickResult([a, { ...b, result: { ...b.result, drawn: ['01', '02', '03', '04', '05', '06'] } }]), /diferentes/);
});
test('IA: valores estranhos viram 00 e nunca somem', () => {
  const ans = t => parseAnswer({ candidates: [{ content: { parts: [{ thought: true, text: '{x}' }, { text: t }] } }] });
  assert.deepEqual(ans('{"concurso":3100,"jogos":[[5,"14",null,238,47,80,1.5]]}'), { contest: '3100', games: [[5, 14, 0, 0, 47, 80, 0]] });
  assert.deepEqual(ans('{"concurso":null,"jogos":[]}'), { contest: '', games: [] });
  assert.throws(() => ans('nada'), /incompleta/);
});

// ---------- PDF ----------
test('PDF: todos os jogos aparecem e a estrutura é válida', () => {
  const sections = [
    { label: 'Família ❤️', tickets: Array.from({ length: 60 }, (_, i) => ({ label: `Jogo (${i})`, numbers: [1, 2, 3, 4, 5, 6 + (i % 50)] })) },
    { label: 'Trabalho', tickets: [{ label: 'Grande', numbers: Array.from({ length: 20 }, (_, i) => i + 1) }] }
  ];
  const run = drawn => Buffer.from(buildReport({ contestTitle: 'Mega da Virada, concurso 3100', dateText: '01/01/2027', sections, drawn, generatedAt: 'hoje' })).toString('latin1');
  const pdf = run(null);
  assert.ok(pdf.startsWith('%PDF-1.4') && pdf.endsWith('%%EOF\n'));
  for (let i = 0; i < 60; i++) assert.ok(pdf.includes(`(Jogo \\(${i}\\)) Tj`), `jogo ${i}`);
  assert.ok(pdf.includes('(Grupo Família) Tj') && pdf.includes('(Grupo Trabalho) Tj'));
  const table = pdf.slice(Number(pdf.match(/startxref\n(\d+)/)[1]));
  assert.ok(table.startsWith('xref'));
  [...table.matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => assert.ok(pdf.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)));
  for (const m of pdf.matchAll(/\/Length (\d+) >>\nstream\n/g)) {
    assert.equal(pdf.slice(m.index + m[0].length + Number(m[1])).startsWith('endstream'), true);
  }
  assert.ok(!pdf.includes('Premiação'), 'sem sorteio não há prêmio');
  assert.ok(run(['01', '02', '03', '04', '05', '06']).includes('Premiação'));
});
test('PDF do bolão: participantes, pagamentos e prêmio', () => {
  const people = Array.from({ length: 40 }, (_, i) => ({ id: `${i}`, name: `Pessoa ${i}`, quotas: 1, paid: i > 0 }));
  const tickets = [{ label: 'Jogo', numbers: [1, 2, 3, 4, 5, 6] }];
  const run = (drawn, showPaid) => {
    const sum = calc.poolSummary({ people, totalCents: 40000, onlyPaid: false }, tickets.map(t => t.numbers), drawn || dados.EMPTY_DRAWN, { 6: 400000, 5: null, 4: null });
    return Buffer.from(buildPoolReport({ label: 'Família', tickets, sum, showPaid, drawn, contestTitle: 'X', dateText: '', generatedAt: 'hoje' })).toString('latin1');
  };
  const before = run(null, true);
  for (let i = 0; i < 40; i++) assert.ok(before.includes(`(Pessoa ${i}) Tj`));
  assert.equal(before.match(/\(A pagar\) Tj/g).length, 1);
  assert.ok(!before.includes('Recebe') && !before.includes('Premiação'));
  assert.equal(before.match(/\/Type \/Page /g).length, 1, '40 participantes e o jogo cabem em uma folha');
  assert.ok(!/Pagou|A pagar|A receber/.test(run(null, false)), 'situação oculta quando pedido');
  const after = run(['01', '02', '03', '04', '05', '06'], true);
  const poolPdf = (showPaid, games) => {
    const drawn = ['01', '02', '03', '04', '05', '06'];
    const sum = calc.poolSummary({ people, totalCents: 40000, onlyPaid: true }, games.map(t => t.numbers), drawn, { 6: 400000, 5: null, 4: null });
    return Buffer.from(buildPoolReport({ label: 'F', tickets: games, sum, showPaid, drawn, contestTitle: 'X', dateText: '', generatedAt: '' })).toString('latin1');
  };
  assert.ok(!/Recebe|Sem direito|não pagou/.test(poolPdf(false, tickets)), 'não revela quem não pagou');
  assert.equal(poolPdf(true, tickets).match(/Sem direito/g).length, 1);
  assert.ok(poolPdf(true, []).includes('ainda não foram cadastrados'));
  assert.ok(after.includes('(Recebe R$ 100,00) Tj') && after.includes('Premiação'));
});
test('PDF do resultado: acertos por cartão e valor por jogador', () => {
  const people = [{ id: '1', name: 'Ana', quotas: 2, paid: true }, { id: '2', name: 'Bia', quotas: 1, paid: true }];
  const drawn = ['01', '02', '03', '04', '05', '06'];
  const run = (games, prizes) => {
    const tickets = games.map((numbers, i) => ({ label: `C${i}`, numbers, createdAt: i }));
    const sum = calc.poolSummary({ people, totalCents: null, onlyPaid: false }, games, drawn, prizes);
    return Buffer.from(buildResultReport({ label: 'F', tickets, sum, prizes, drawn, contestTitle: 'X', dateText: '', generatedAt: '' })).toString('latin1');
  };
  const games = [[1, 20, 21, 22, 23, 24], [1, 2, 3, 4, 5, 20], [1, 2, 3, 4, 20, 21, 22]];
  const pdf = run(games, { 6: null, 5: 90000, 4: 10000 });
  ['(1 acerto)', '(5 acertos)', '(4 acertos)', '(1 Quina: R$ 900,00)', '(3 Quadras: R$ 300,00)', '(R$ 1.200,00)', '(R$ 800,00)', '(R$ 400,00)']
    .forEach(t => assert.ok(pdf.includes(`${t} Tj`), t));
  assert.ok(pdf.indexOf('(C1)') < pdf.indexOf('(C2)') && pdf.indexOf('(C2)') < pdf.indexOf('(C0)'), 'mais acertos primeiro');
  const pending = run(games, { 6: null, 5: null, 4: 10000 });
  assert.ok(pending.includes('(Pendente de confirmação) Tj') && pending.includes('(pendente) Tj') && !pending.includes('(R$ 1.200,00)'));
  assert.ok(pending.includes('os ganhadores e o valor da Quina.'), 'diz qual faixa falta');
  assert.ok(pending.includes('(1 Quina: valor pendente de confirmação) Tj') && pending.includes('(3 Quadras: R$ 300,00) Tj'));
  assert.ok(!/pendente/i.test(pdf) && !/pendente/i.test(run([games[0]], { 6: null, 5: null, 4: null })), 'sem prêmio ou com valores não há pendência');
  assert.ok(run([games[0]], { 6: null, 5: null, 4: null }).includes('Nenhum cartão com 4 ou mais acertos'));
});
test('PDF: acentos ficam, emojis saem, nome comprido é cortado', () => {
  assert.equal(toWinAnsi('Bolão ⚽ do Zé'), 'Bolão do Zé');
  const twice = toWinAnsi(toWinAnsi('Bilhete – “A”…'));
  assert.equal(twice, toWinAnsi('Bilhete – “A”…'));
  assert.equal(twice.length, 14);
  const t = fitText('Nome muito comprido mesmo para caber na coluna', 118, 10.5, true);
  assert.ok(t.endsWith('…') && textWidth(t, 10.5, true) <= 118);
});

// ---------- Publicação ----------
test('sw.js: mesma versão do app e lista de arquivos completa', () => {
  const sw = read('./sw.js');
  assert.equal(sw.match(/VERSION = '([^']+)'/)[1], dados.APP_VERSION, 'mude a versão em sw.js e em dados.js');
  const listed = sw.match(/FILES = \[([\s\S]*?)\]/)[1].match(/'[^']+'/g).map(x => x.slice(1, -1));
  const ignore = ['sw.js', 'testes.test.js'];
  const present = readdirSync(new URL('.', import.meta.url)).filter(f => /\.(js|css)$/.test(f) && !ignore.includes(f));
  assert.deepEqual(present.filter(f => !listed.includes(f)), [], 'arquivo novo fora da lista do sw.js');
  listed.forEach(f => read(`./${f}`));
});
test('todo elemento usado no código existe na página', () => {
  const html = read('./index.html');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'id repetido');
  readdirSync(new URL('.', import.meta.url)).filter(f => f.endsWith('.js') && f !== 'testes.test.js').forEach(f => {
    for (const m of read(`./${f}`).matchAll(/\$\('([^']+)'\)/g)) assert.ok(ids.includes(m[1]), `${f}: #${m[1]}`);
  });
});
