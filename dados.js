// Modelo de dados, migração das versões antigas e gravação. Não depende da tela.
import { validateNumbers, pad2 } from './calc.js';

export const APP_VERSION = '4.1';
export const STORAGE_KEY = 'mega_virada_app_v1'; // mesma chave desde a versão 1: os jogos continuam no lugar
export const RECOVERY_KEY = 'mega_virada_app_v1_recuperacao';

export const GROUP_COLORS = 8; // classes cor-0 a cor-7 em styles.css
export const GROUP_EMOJIS = ['👤', '👨‍👩‍👧‍👦', '💼', '👥', '❤️', '⚽', '⛪', '🎓', '🏠', '🍻', '🏋️', '🎮', '🐾', '🚗', '🌎', '⭐'];
export const MAX_GROUPS = 20;        // limite ao criar pela tela
const MAX_GROUPS_READ = 500;         // ao ler dados: só uma proteção, nunca descarta grupos reais
export const defaultGroups = () => [
  { id: 'pessoal', label: 'Pessoal', emoji: '👤', color: 0 },
  { id: 'familia', label: 'Família', emoji: '👨‍👩‍👧‍👦', color: 1 },
  { id: 'trabalho', label: 'Trabalho', emoji: '💼', color: 2 }
];
export const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash'];

export const EMPTY_DRAWN = ['', '', '', '', '', ''];
export const DEMO_DRAWN = ['05', '14', '23', '38', '47', '56'];
export const DEFAULT_CONTEST_ID = 'c-3100';

let seq = 0;
export const newId = prefix => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const groupIn = (groups, id) => groups.find(g => g.id === id) || groups[0];
const sameName = (a, b) => a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR');

// Valor por aposta ganhadora (centavos) e número de acertadores de cada faixa; null = não divulgado.
export const noPrizes = () => ({ prizes: { 6: null, 5: null, 4: null }, winners: { 6: null, 5: null, 4: null } });

export const emptyPool = () => ({ people: [], totalCents: null, onlyPaid: false });
export function newContest(fields) {
  return {
    id: newId('c'), number: '', name: 'Mega-Sena', date: '',
    drawn: [...EMPTY_DRAWN], ...noPrizes(), source: '',
    test: false,      // dezenas digitadas antes do sorteio
    confirmed: false, // digitadas à mão e confirmadas pelo usuário como resultado oficial
    pools: {}, // id do grupo → bolão; só existe depois de usado
    ...fields
  };
}
export const defaultContest = () =>
  newContest({ id: DEFAULT_CONTEST_ID, number: '3100', name: 'Mega da Virada', date: '2027-01-01' });

// ---------- Exemplos ----------
const DEMO = [
  ['demo-1', 'Bolão Família #01', 'familia', [5, 14, 23, 38, 47, 56, 60]],
  ['demo-2', 'Bolão Família #02', 'familia', [5, 14, 23, 38, 41, 52]],
  ['demo-3', 'Bolão Família #03', 'familia', [3, 14, 29, 44, 51, 59]],
  ['demo-4', 'Bolão Trabalho #01', 'trabalho', [5, 14, 23, 38, 47, 55, 58]],
  ['demo-5', 'Bolão Trabalho #02', 'trabalho', [5, 14, 23, 31, 42, 50]],
  ['demo-6', 'Bolão Trabalho #03', 'trabalho', [8, 19, 27, 38, 47, 56]],
  ['demo-7', 'Meu Jogo #01', 'pessoal', [5, 14, 23, 38, 49, 53, 60]],
  ['demo-8', 'Meu Jogo #02', 'pessoal', [2, 11, 23, 34, 47, 59]],
  ['demo-9', 'Meu Jogo #03', 'pessoal', [1, 10, 22, 33, 44, 55]]
];
const DEMO_NUMBERS = new Map(DEMO.map(d => [d[0], d[3].join()]));

export const createDemoTickets = (contestId, groups) => DEMO.map(([id, label, group, numbers], i) =>
  ({ id, label, group: groupIn(groups, group).id, numbers: [...numbers], createdAt: Date.now() - (9 - i) * 1000, contestId }));

// Só é exemplo se o id E as dezenas forem os originais (um exemplo editado vira jogo do usuário).
export const isDemoTicket = t => DEMO_NUMBERS.get(t.id) === t.numbers.join();

// Remove os exemplos (e o sorteio de exemplo) sem tocar nos jogos reais.
export function dropDemo(state) {
  const demo = state.tickets.filter(isDemoTicket);
  if (!demo.length) return;
  const contests = new Set(demo.map(t => t.contestId));
  state.tickets = state.tickets.filter(t => !isDemoTicket(t));
  state.contests.forEach(c => {
    if (contests.has(c.id) && c.drawn.join() === DEMO_DRAWN.join()) c.drawn = [...EMPTY_DRAWN];
  });
}

// ---------- Validação do que vem de fora (armazenamento, backup) ----------
const isObj = o => Boolean(o) && typeof o === 'object' && !Array.isArray(o);
const text = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
// Inteiro não negativo (centavos ou contagem) ou null.
const centsOrNull = v => Number.isSafeInteger(v) && v >= 0 ? v : null;

export function sanitizeTicket(t) {
  if (!isObj(t) || !Array.isArray(t.numbers)) return null;
  const check = validateNumbers(t.numbers.map(n =>
    (typeof n === 'number' || (typeof n === 'string' && /^\d{1,2}$/.test(n))) ? Number(n) : NaN));
  if (!check.valid) return null;
  const clean = {
    id: text(t.id, 80) || newId('t'),
    label: text(t.label, 80) || 'Sem nome',
    group: text(t.group, 80), // conferido em readContent
    numbers: check.sorted,
    createdAt: Number.isFinite(t.createdAt) ? t.createdAt : Date.now(),
    contestId: text(t.contestId, 80)
  };
  if (text(t.photoId, 80)) clean.photoId = text(t.photoId, 80);
  if (typeof t.photo === 'string' && t.photo.startsWith('data:image/')) clean.photo = t.photo;
  return clean;
}

export function sanitizeDrawn(d) {
  if (!Array.isArray(d) || d.length !== 6) return [...EMPTY_DRAWN];
  return d.map(v => {
    const x = String(v == null ? '' : v).trim();
    return /^\d{1,2}$/.test(x) && Number(x) > 0 ? pad2(Number(x)) : '';
  });
}

function sanitizePool(p) {
  if (!isObj(p)) return emptyPool();
  return {
    people: (Array.isArray(p.people) ? p.people : []).filter(isObj).map(x => ({
      id: text(x.id, 80) || newId('p'),
      name: text(x.name, 60) || 'Sem nome',
      quotas: Number.isInteger(x.quotas) && x.quotas >= 1 && x.quotas <= 999 ? x.quotas : 1,
      paid: x.paid === true
    })),
    totalCents: centsOrNull(p.totalCents),
    onlyPaid: p.onlyPaid === true
  };
}

export function sanitizeGroups(list) {
  const out = [];
  (Array.isArray(list) ? list : []).filter(isObj).forEach(g => {
    const id = text(g.id, 80);
    const label = text(g.label, 20);
    if (!id || !label || out.length >= MAX_GROUPS_READ || out.some(x => x.id === id || sameName(x.label, label))) return;
    out.push({
      id, label,
      emoji: GROUP_EMOJIS.includes(g.emoji) ? g.emoji : '👥',
      color: Number.isInteger(g.color) && g.color >= 0 && g.color < GROUP_COLORS ? g.color : out.length % GROUP_COLORS
    });
  });
  return out.length ? out : defaultGroups();
}

export function sanitizeContest(c) {
  if (!isObj(c)) return null;
  const prizes = isObj(c.prizes) ? c.prizes : {};
  const winners = isObj(c.winners) ? c.winners : {};
  const pools = isObj(c.pools) ? c.pools : {};
  return {
    id: text(c.id, 80) || newId('c'),
    number: /^\d{1,5}$/.test(c.number) ? String(c.number) : '',
    name: text(c.name, 40) || 'Mega-Sena',
    date: /^\d{4}-\d{2}-\d{2}$/.test(c.date) ? c.date : '',
    drawn: sanitizeDrawn(c.drawn),
    prizes: { 6: centsOrNull(prizes[6]), 5: centsOrNull(prizes[5]), 4: centsOrNull(prizes[4]) },
    winners: { 6: centsOrNull(winners[6]), 5: centsOrNull(winners[5]), 4: centsOrNull(winners[4]) },
    source: text(c.source, 120),
    test: c.test === true,
    confirmed: c.confirmed === true,
    pools: Object.fromEntries(Object.entries(pools).map(([g, p]) => [g, sanitizePool(p)]))
  };
}

// Lê contests + tickets de qualquer versão (v1/v2 tinham um único sorteio em "drawn").
export function readContent(parsed) {
  const groups = sanitizeGroups(parsed.groups);
  let contests = (Array.isArray(parsed.contests) ? parsed.contests : []).map(sanitizeContest).filter(Boolean);
  contests = contests.filter((c, i) => contests.findIndex(x => x.id === c.id) === i);
  if (!contests.length) contests = [{ ...defaultContest(), drawn: sanitizeDrawn(parsed.drawn) }];
  contests.forEach(c => Object.keys(c.pools).forEach(g => { if (!groups.some(x => x.id === g)) delete c.pools[g]; }));
  const ids = new Set(contests.map(c => c.id));
  const photos = Array.isArray(parsed.photos) ? parsed.photos : [];
  const all = parsed.tickets
    .map(t => isObj(t) && Number.isInteger(t.photoRef) ? { ...t, photo: photos[t.photoRef] } : t)
    .map(sanitizeTicket);
  const tickets = all.filter(Boolean);
  tickets.forEach(t => {
    if (!ids.has(t.contestId)) t.contestId = contests[0].id;
    t.group = groupIn(groups, t.group).id;
  });
  return { groups, contests, tickets, lost: all.length - tickets.length };
}

// ---------- Backup ----------
export const contestKey = c => c.number || c.id;
export function ticketKey(t, { contests, groups }) {
  const c = contests.find(x => x.id === t.contestId);
  return [c ? contestKey(c) : '', groupIn(groups, t.group).label, t.label, t.numbers.join(' ')].join('|');
}

function hash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export function poolsSignature(contests) {
  const used = contests
    .map(c => [contestKey(c), Object.entries(c.pools).filter(([, p]) => p.people.length)])
    .filter(([, pools]) => pools.length);
  return used.length ? hash(JSON.stringify(used)) : '';
}

export function markBackedUp(state) {
  state.backedUp = {
    keys: state.tickets.filter(t => !isDemoTicket(t)).map(t => hash(ticketKey(t, state))),
    pools: poolsSignature(state.contests)
  };
}

export function pendingBackup(state) {
  const saved = new Set(state.backedUp.keys);
  const pools = poolsSignature(state.contests);
  return {
    tickets: state.tickets.filter(t => !isDemoTicket(t) && !saved.has(hash(ticketKey(t, state)))).length,
    pools: pools !== '' && pools !== state.backedUp.pools
  };
}

export function buildBackup(state) {
  return {
    app: 'Mega Virada Conferidor',
    version: 3,
    exportedAt: new Date().toISOString(),
    groups: state.groups,
    contests: state.contests,
    tickets: state.tickets.filter(t => !isDemoTicket(t)).map(t => ({ ...t }))
  };
}

// Tira a chave da IA de um texto salvo, mesmo que o JSON esteja danificado ou cortado.
export const maskApiKey = raw => raw.replace(/("apiKey"\s*:\s*")(?:[^"\\]|\\.)*/g, '$1');

export function parseBackup(textContent) {
  let parsed;
  try { parsed = JSON.parse(textContent); } catch (e) { throw new Error('o arquivo não é um backup .json válido.'); }
  if (!isObj(parsed) || !Array.isArray(parsed.tickets)) throw new Error('formato de backup inválido.');
  const content = readContent(parsed);
  content.tickets = content.tickets.filter(t => !isDemoTicket(t));
  if (!content.tickets.length) throw new Error('nenhum jogo válido encontrado no arquivo.');
  // A foto do arquivo ganha um id novo ao ser gravada. Sem foto no arquivo, o id é conferido em
  // dropMissingPhotos: só fica se a foto existir neste aparelho.
  content.tickets.forEach(t => { if (t.photo) delete t.photoId; });
  return content;
}

// O que seria adicionado por "Juntar": só jogos que ainda não estão no aparelho.
export function freshTickets(state, backup) {
  const current = state.tickets.filter(t => !isDemoTicket(t));
  const ids = new Set(current.map(t => t.id));
  const keys = new Set(current.map(t => ticketKey(t, state)));
  return backup.tickets.filter(t => !ids.has(t.id) && !keys.has(ticketKey(t, backup)));
}

export function mergeBackup(state, backup) {
  const fresh = freshTickets(state, backup);
  dropDemo(state);

  // Grupos: casa pelo id ou pelo nome; só cria os que forem necessários.
  const groupMap = new Map();
  const mapGroup = id => {
    if (!groupMap.has(id)) {
      const theirs = groupIn(backup.groups, id);
      let mine = state.groups.find(g => g.id === theirs.id) || state.groups.find(g => sameName(g.label, theirs.label));
      if (!mine) { mine = theirs; state.groups.push(mine); }
      groupMap.set(id, mine.id);
    }
    return groupMap.get(id);
  };

  const contestMap = new Map();
  backup.contests.forEach(bc => {
    const oldId = bc.id;
    let mine = state.contests.find(c => bc.number ? c.number === bc.number : c.id === bc.id);
    const pools = Object.entries(bc.pools).filter(([, p]) => p.people.length);
    if (!mine) {
      mine = { ...bc, pools: {}, id: state.contests.some(c => c.id === bc.id) ? newId('c') : bc.id };
      state.contests.push(mine);
    } else if (!mine.drawn.some(Boolean)) {
      Object.assign(mine, { drawn: bc.drawn, prizes: bc.prizes, winners: bc.winners, source: bc.source, test: bc.test, confirmed: bc.confirmed });
    }
    contestMap.set(oldId, mine.id);
    pools.forEach(([g, p]) => {
      const id = mapGroup(g);
      if (!mine.pools[id] || !mine.pools[id].people.length) mine.pools[id] = p;
    });
  });
  fresh.forEach(t => { t.contestId = contestMap.get(t.contestId); t.group = mapGroup(t.group); });
  state.tickets.push(...fresh);
  return fresh.length;
}

export function replaceWithBackup(state, backup) {
  state.groups = backup.groups;
  state.contests = backup.contests;
  state.tickets = backup.tickets;
  state.activeContestId = backup.tickets[0].contestId;
  fixChoices(state);
}

// ---------- Grupos ----------
export function groupNameProblem(groups, label, ignoreId) {
  const name = label.trim();
  if (!name) return 'Digite o nome do grupo.';
  if (name.length > 20) return 'Use até 20 letras no nome do grupo.';
  if (groups.some(g => g.id !== ignoreId && sameName(g.label, name))) return `Já existe um grupo chamado "${name}".`;
  if (!ignoreId && groups.length >= MAX_GROUPS) return `Limite de ${MAX_GROUPS} grupos atingido.`;
  return '';
}

export function addGroup(state, label, emoji) {
  const used = state.groups.map(g => g.color);
  const free = [...Array(GROUP_COLORS).keys()].find(c => !used.includes(c));
  const g = { id: newId('g'), label: label.trim(), emoji, color: free ?? state.groups.length % GROUP_COLORS };
  state.groups.push(g);
  return g;
}

// moveTo: id do grupo que recebe os jogos, ou null para apagar os jogos junto.
export function removeGroup(state, id, moveTo) {
  if (state.groups.length < 2) throw new Error('É preciso ter pelo menos um grupo.');
  state.groups = state.groups.filter(g => g.id !== id);
  state.tickets = state.tickets.filter(t => t.group !== id || (moveTo && !isDemoTicket(t)));
  state.tickets.forEach(t => { if (t.group === id) t.group = moveTo; });
  state.contests.forEach(c => { delete c.pools[id]; });
  fixChoices(state);
}

// Garante que filtros e seleções apontem para grupos que existem.
export function fixChoices(state) {
  const exists = id => state.groups.some(g => g.id === id);
  ['activeGroupLock', 'poolGroup'].forEach(k => { if (!exists(state[k])) state[k] = state.groups[0].id; });
  ['conferirFilter', 'cartoesFilter'].forEach(k => { if (!exists(state[k])) state[k] = 'todos'; });
}

// ---------- Armazenamento ----------
export function createStore(storage) {
  const state = {
    groups: defaultGroups(), contests: [defaultContest()], activeContestId: DEFAULT_CONTEST_ID, tickets: [],
    activeGroupLock: 'pessoal', conferirFilter: 'todos', cartoesFilter: 'todos', poolGroup: 'familia',
    apiKey: '', apiModel: GEMINI_MODELS[0], saveThumbs: true,
    backedUp: { keys: [], pools: '' }
  };
  let lastRaw = null; // o que esta janela leu ou gravou por último
  const store = { state, recoveryRaw: null, blocked: false, problem: null };

  store.contest = () => state.contests.find(c => c.id === state.activeContestId) || state.contests[0];
  store.group = id => groupIn(state.groups, id);
  store.pool = gid => store.contest().pools[gid] || emptyPool();
  // Para alterar o bolão (dentro de commit): cria na primeira vez.
  store.editPool = gid => { const c = store.contest(); return c.pools[gid] || (c.pools[gid] = emptyPool()); };
  store.contestTickets = () => { const id = store.contest().id; return state.tickets.filter(t => t.contestId === id); };

  // Guarda a cópia original antes de qualquer gravação; se não couber, bloqueia novas gravações.
  function quarantine(raw, reason) {
    if (store.recoveryRaw === raw) return; // já guardado e já avisado
    try {
      if (store.recoveryRaw) throw new Error('já existe uma cópia');
      storage.setItem(RECOVERY_KEY, raw);
    } catch (e) {
      store.blocked = true;
    }
    store.recoveryRaw = raw;
    store.problem = `${reason}\n\nNada foi apagado: baixe a cópia original em Ajustes.` +
      (store.blocked ? '\n\nAté você descartar essa cópia, novos dados NÃO serão salvos.' : '');
  }

  store.load = () => {
    let raw;
    try {
      raw = storage.getItem(STORAGE_KEY);
      lastRaw = raw;
      store.recoveryRaw = storage.getItem(RECOVERY_KEY);
    } catch (e) {
      store.problem = 'O navegador está bloqueando o armazenamento. Os jogos cadastrados agora NÃO ficarão salvos.';
      return;
    }
    if (!raw) {
      state.tickets = createDemoTickets(DEFAULT_CONTEST_ID, state.groups);
      state.contests[0].drawn = [...DEMO_DRAWN];
      store.save();
      return;
    }
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch (e) { /* tratado abaixo */ }
    if (!isObj(parsed) || !Array.isArray(parsed.tickets)) {
      quarantine(raw, 'Os dados salvos estão danificados e não puderam ser lidos.');
      return;
    }
    const { groups, contests, tickets, lost } = readContent(parsed);
    state.groups = groups;
    state.contests = contests;
    state.tickets = tickets;
    state.activeContestId = contests.some(c => c.id === parsed.activeContestId) ? parsed.activeContestId : contests[0].id;
    ['activeGroupLock', 'conferirFilter', 'cartoesFilter', 'poolGroup'].forEach(k => {
      if (typeof parsed[k] === 'string') state[k] = parsed[k];
    });
    fixChoices(state);
    if (typeof parsed.apiKey === 'string') state.apiKey = parsed.apiKey;
    if (GEMINI_MODELS.includes(parsed.apiModel)) state.apiModel = parsed.apiModel;
    state.saveThumbs = parsed.saveThumbs !== false;
    if (isObj(parsed.backedUp) && Array.isArray(parsed.backedUp.keys)) {
      state.backedUp = { keys: parsed.backedUp.keys.map(String), pools: String(parsed.backedUp.pools || '') };
    }
    if (lost > 0) quarantine(raw, `${lost} cartão(ões) salvo(s) estão danificados e não puderam ser lidos.`);
  };

  // Fotos embutidas (versões antigas, até serem movidas para o IndexedDB) são gravadas uma única vez.
  function serialize(tickets) {
    const photos = [];
    const index = new Map();
    const slim = tickets.map(({ photo, ...t }) => {
      if (!photo) return t;
      if (!index.has(photo)) { index.set(photo, photos.length); photos.push(photo); }
      return { ...t, photoRef: index.get(photo) };
    });
    return JSON.stringify({ schema: 3, ...state, tickets: slim, photos });
  }

  // true se outra aba ou janela gravou depois da última leitura desta.
  store.changedElsewhere = () => {
    try { return storage.getItem(STORAGE_KEY) !== lastRaw; } catch (e) { return false; }
  };

  store.save = () => {
    if (store.blocked) return { ok: false, photosRemoved: 0 };
    if (store.changedElsewhere()) return { ok: false, photosRemoved: 0, conflict: true }; // nunca sobrescreve
    const write = tickets => {
      const raw = serialize(tickets);
      try { storage.setItem(STORAGE_KEY, raw); } catch (e) { return false; }
      lastRaw = raw;
      return true;
    };
    if (write(state.tickets)) return { ok: true, photosRemoved: 0 };
    // Memória cheia: abre mão das fotos embutidas mais antigas, nunca dos jogos.
    const oldest = state.tickets.filter(t => t.photo).sort((a, b) => a.createdAt - b.createdAt);
    const dropped = new Set();
    for (const photo of new Set(oldest.map(t => t.photo))) {
      dropped.add(photo);
      if (write(state.tickets.map(t => dropped.has(t.photo) ? { ...t, photo: undefined } : t))) {
        state.tickets.forEach(t => { if (dropped.has(t.photo)) delete t.photo; });
        return { ok: true, photosRemoved: dropped.size };
      }
    }
    return { ok: false, photosRemoved: 0 };
  };

  // Aplica uma alteração e só a mantém se ela for realmente gravada.
  store.commit = change => {
    const before = {
      tickets: state.tickets.map(t => ({ ...t })),
      contests: JSON.parse(JSON.stringify(state.contests)),
      groups: state.groups.map(g => ({ ...g })),
      activeContestId: state.activeContestId, activeGroupLock: state.activeGroupLock, poolGroup: state.poolGroup,
      conferirFilter: state.conferirFilter, cartoesFilter: state.cartoesFilter,
      backedUp: state.backedUp
    };
    change(state);
    const res = store.save();
    if (!res.ok) Object.assign(state, before);
    return res;
  };

  store.discardRecovery = () => {
    try { storage.removeItem(RECOVERY_KEY); } catch (e) { /* nada a remover */ }
    store.recoveryRaw = null;
    store.blocked = false;
    return store.save();
  };

  // Próximo nome livre no grupo, dentro do concurso ativo.
  store.nextLabel = (groupId, used = []) => {
    const prefix = store.group(groupId).label;
    const inGroup = store.contestTickets().filter(t => t.group === groupId && !isDemoTicket(t));
    const taken = new Set([...inGroup.map(t => t.label), ...used]);
    let n = inGroup.length + 1;
    while (taken.has(`${prefix} #${pad2(n)}`)) n++;
    return `${prefix} #${pad2(n)}`;
  };

  return store;
}
