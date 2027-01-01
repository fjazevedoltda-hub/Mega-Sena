// Regras puras: dezenas, premiação, dinheiro e rateio. Nada aqui depende da tela ou do navegador.

export const MIN_DEZENAS = 6;
export const MAX_DEZENAS = 20;
export const PRECO_JOGO_CENTAVOS = 600; // aposta simples de 6 dezenas (2026)

export const pad2 = n => String(n).padStart(2, '0');

export function comb(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = r * (n - k + i) / i;
  return Math.round(r);
}

// ---------- Dezenas ----------

// "05142338" e "05 14 23 38" são equivalentes: sequências longas são quebradas de 2 em 2.
export function dezenaTokens(str) {
  const runs = String(str || '').match(/\d+/g) || [];
  return runs.flatMap(r => r.length > 2 ? r.match(/\d{1,2}/g) : [r]);
}

export const parseNumberString = str => dezenaTokens(str).map(m => parseInt(m, 10));

export function validateNumbers(nums) {
  if (!Array.isArray(nums)) return { valid: false, reason: 'Lista inválida' };
  const seen = new Set();
  for (const n of nums) {
    if (!Number.isInteger(n) || n < 1 || n > 60) {
      return { valid: false, reason: `Número inválido (${Number.isInteger(n) ? pad2(n) : '?'}) — use apenas de 01 a 60.` };
    }
    if (seen.has(n)) return { valid: false, reason: `Número repetido (${pad2(n)}).` };
    seen.add(n);
  }
  if (nums.length < MIN_DEZENAS || nums.length > MAX_DEZENAS) {
    return { valid: false, reason: `Tem ${nums.length} número(s) — precisa ter de ${MIN_DEZENAS} a ${MAX_DEZENAS} dezenas.` };
  }
  return { valid: true, sorted: [...seen].sort((a, b) => a - b) };
}

export function describeNumbers(n) {
  return `${n} dezenas${n > 6 ? ` = ${comb(n, 6).toLocaleString('pt-BR')} jogos` : ''}`;
}

// ---------- Sorteio e premiação ----------

export function getDrawStatus(drawn) {
  const nums = [];
  let error = false;
  drawn.forEach(val => {
    const v = String(val || '');
    if (v.length < 2) return; // vazio ou ainda sendo digitado
    const n = parseInt(v, 10);
    if (!(n >= 1 && n <= 60) || nums.includes(n)) error = true;
    else nums.push(n);
  });
  return { nums, error, complete: !error && nums.length === 6 };
}

// Horário de Brasília: domingos e 1º de janeiro (Mega da Virada) às 11h; demais dias às 21h.
export function drawTime(date) {
  const sunday = new Date(`${date}T12:00:00Z`).getUTCDay() === 0;
  const hour = sunday || date.endsWith('-01-01') ? '11' : '21';
  return new Date(`${date}T${hour}:00:00-03:00`).getTime();
}
export const drawHappened = contest => !contest.date || Date.now() >= drawTime(contest.date);

const drawDayStarted = contest => !contest.date || Date.now() >= new Date(`${contest.date}T00:00:00-03:00`).getTime();

// Dezenas digitadas antes do sorteio são um teste, não um resultado, a menos que o usuário confirme.
export const isTestDraw = contest =>
  contest.drawn.some(Boolean) && !contest.confirmed && (contest.test === true || !drawHappened(contest));

// O usuário só pode confirmar a partir do dia do sorteio, com as 6 dezenas válidas.
export const canConfirmDraw = contest =>
  isTestDraw(contest) && drawDayStarted(contest) && getDrawStatus(contest.drawn).complete;

// Aviso sobre a origem do resultado, usado nos PDFs.
export function sourceWarning(contest) {
  if (!contest.source) return 'Resultado digitado manualmente. Confirme no site da Caixa.';
  return contest.source.includes('não oficial') ? 'Resultado de fonte não oficial. Confirme no site da Caixa.' : '';
}

// Premiação do concurso inteiro (não só do usuário). null enquanto a Caixa não divulgar os acertadores.
export function contestPrizes({ prizes, winners }) {
  const tiers = [[6, 'Sena'], [5, 'Quina'], [4, 'Quadra']].map(([hits, name]) => {
    const count = winners[hits];
    const each = prizes[hits];
    return { hits, name, count, each, total: count === 0 ? 0 : count != null && each != null ? count * each : null };
  });
  if (tiers.every(t => t.count == null)) return null;
  return { tiers, total: tiers.some(t => t.total == null) ? null : tiers.reduce((a, t) => a + t.total, 0) };
}

// Uma aposta de N dezenas equivale a C(N,6) jogos simples:
// com k acertos, C(k,j) * C(N-k, 6-j) deles têm exatamente j acertos.
export function evaluateNumbers(numbers, drawnSet) {
  const hits = numbers.filter(n => drawnSet.has(n));
  const k = hits.length;
  const rest = numbers.length - k;
  const megas = comb(k, 6);
  const quinas = comb(k, 5) * comb(rest, 1);
  const quadras = comb(k, 4) * comb(rest, 2);
  return {
    hitsCount: k,
    hitsSet: new Set(hits),
    megas, quinas, quadras,
    isAwarded: megas + quinas + quadras > 0,
    tier: megas ? 'mega' : quinas ? 'quina' : quadras ? 'quadra' : 'none',
    prizeText: prizeParts({ megas, quinas, quadras }).join(' + ')
  };
}

export function prizeParts({ megas, quinas, quadras }) {
  return [[megas, 'Mega'], [quinas, 'Quina'], [quadras, 'Quadra']]
    .filter(([q]) => q > 0)
    .map(([q, nome]) => `${q} ${nome}${q > 1 ? 's' : ''}`);
}

export function sumPrizes(list) {
  return list.reduce((a, e) => ({
    megas: a.megas + e.megas, quinas: a.quinas + e.quinas, quadras: a.quadras + e.quadras
  }), { megas: 0, quinas: 0, quadras: 0 });
}

// Faixas premiadas cujo valor ainda não foi informado, ex.: "da Quina e da Quadra".
export function missingPrizes({ megas, quinas, quadras }, prizes) {
  return [[megas, 6, 'da Sena'], [quinas, 5, 'da Quina'], [quadras, 4, 'da Quadra']]
    .filter(([qtd, faixa]) => qtd > 0 && prizes[faixa] == null)
    .map(x => x[2]).join(', ').replace(/, ([^,]*)$/, ' e $1');
}

// Valor em centavos; null quando falta o valor de alguma faixa premiada.
export function prizeValue({ megas, quinas, quadras }, prizes) {
  let total = 0;
  for (const [qtd, faixa] of [[megas, 6], [quinas, 5], [quadras, 4]]) {
    if (!qtd) continue;
    if (!prizes || prizes[faixa] == null) return null;
    total += qtd * prizes[faixa];
  }
  return total;
}

// ---------- Dinheiro (sempre em centavos inteiros) ----------

export function formatMoney(cents) {
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${cents < 0 ? '-' : ''}R$ ${reais},${pad2(abs % 100)}`;
}

// Aceita "1.234,56", "1234,5", "1234.56" e "R$ 1.234". Vazio → null; texto inválido → NaN.
export function parseMoney(str) {
  let s = String(str == null ? '' : str).replace(/R\$|\s/g, '');
  if (!s) return null;
  if (s.includes(',')) {
    if (!/^(\d+|\d{1,3}(\.\d{3})+),\d{1,2}$/.test(s)) return NaN;
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  } else if (!/^\d+(\.\d{1,2})?$/.test(s)) {
    return NaN;
  }
  return Math.round(Number(s) * 100);
}

// Divide sem perder nem criar centavos: a soma das partes é sempre igual ao total.
export function splitCents(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return weights.map(() => 0);
  const T = BigInt(total), S = BigInt(sum);
  const parts = weights.map(w => Number(T * BigInt(w) / S));
  const order = weights
    .map((w, i) => ({ i, r: Number(T * BigInt(w) % S) }))
    .sort((a, b) => b.r - a.r || a.i - b.i);
  let left = total - parts.reduce((a, b) => a + b, 0);
  for (const { i } of order) {
    if (left <= 0) break;
    parts[i]++;
    left--;
  }
  return parts;
}

// ---------- Bolão ----------

export function poolSummary(pool, ticketNumbers, drawn, prizes) {
  const { people, totalCents, onlyPaid } = pool;
  const autoCents = ticketNumbers.reduce((a, nums) => a + comb(nums.length, 6) * PRECO_JOGO_CENTAVOS, 0);
  const costCents = totalCents == null ? autoCents : totalCents;
  const owes = splitCents(costCents, people.map(p => p.quotas));

  const draw = getDrawStatus(drawn);
  const set = new Set(draw.error ? [] : draw.nums);
  const won = sumPrizes(ticketNumbers.map(nums => evaluateNumbers(nums, set)));
  const hasPrize = won.megas + won.quinas + won.quadras > 0;
  const prizeCents = prizeValue(won, prizes);
  const shares = splitCents(prizeCents || 0, people.map(p => (onlyPaid && !p.paid) ? 0 : p.quotas));

  return {
    autoCents, costCents, won, hasPrize, prizeCents,
    drawComplete: draw.complete,
    quotas: people.reduce((a, p) => a + p.quotas, 0),
    paidCents: owes.reduce((a, v, i) => a + (people[i].paid ? v : 0), 0),
    rows: people.map((p, i) => ({ ...p, owesCents: owes[i], shareCents: shares[i] }))
  };
}
