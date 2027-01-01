// Busca do resultado: API da Caixa e, em paralelo, uma API comunitária que espelha a Caixa.
import { pad2 } from './calc.js';

const TIMEOUT_MS = 20000; // a fonte reserva pode demorar para acordar
export const SOURCES = [
  { name: 'Caixa', official: true, url: n => `https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena/${n}` },
  { name: 'API comunitária', official: false, url: n => `https://loteriascaixa-api.herokuapp.com/api/megasena/${n}` }
];

// Aceita os dois formatos; retorna null se não for o resultado completo do concurso pedido.
export function parseResult(json, number) {
  if (!json || String(json.numero ?? json.concurso) !== String(number)) return null;
  const raw = json.listaDezenas || json.dezenas;
  if (!Array.isArray(raw) || raw.length !== 6) return null;
  const nums = raw.map(Number);
  if (nums.some(n => !Number.isInteger(n) || n < 1 || n > 60) || new Set(nums).size !== 6) return null;
  const prizes = { 6: null, 5: null, 4: null };
  const winners = { 6: null, 5: null, 4: null };
  (json.listaRateioPremio || json.premiacoes || []).forEach(p => {
    const faixa = { 1: 6, 2: 5, 3: 4 }[p.faixa];
    const cents = Math.round(Number(p.valorPremio) * 100);
    if (faixa && cents > 0) prizes[faixa] = cents; // zero = sem ganhador ou ainda não divulgado
    const count = Number(p.numeroDeGanhadores ?? p.ganhadores ?? NaN);
    if (faixa && Number.isInteger(count) && count >= 0) winners[faixa] = count;
  });
  // Tudo zerado quer dizer "ainda não divulgado": sempre há acertadores na quadra.
  if (!winners[4]) Object.assign(winners, { 6: null, 5: null, 4: null });
  const d = String(json.dataApuracao || json.data || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return { drawn: nums.sort((a, b) => a - b).map(pad2), prizes, winners, date: d ? `${d[3]}-${d[2]}-${d[1]}` : '' };
}

// Escolhe a fonte oficial quando houver; se as fontes discordarem nas dezenas, não escolhe nenhuma.
export function pickResult(found) {
  const ok = found.filter(f => f.result);
  if (!ok.length) return null;
  if (ok.some(f => f.result.drawn.join() !== ok[0].result.drawn.join())) {
    throw new Error('as fontes consultadas mostram dezenas diferentes. Digite o resultado oficial da Caixa.');
  }
  const best = ok.find(f => f.official) || ok[0];
  const prizes = { ...best.result.prizes };
  const winners = { ...best.result.winners };
  ok.forEach(f => [6, 5, 4].forEach(k => {
    prizes[k] ??= f.result.prizes[k];
    winners[k] ??= f.result.winners[k];
  }));
  return { ...best.result, prizes, winners, source: ok.some(f => f.official) ? 'Caixa' : best.name, official: ok.some(f => f.official) };
}

export async function fetchResult(number) {
  let reached = false;
  const found = await Promise.all(SOURCES.map(async s => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(s.url(number), { signal: ctrl.signal, cache: 'no-store' });
      reached = true;
      return { ...s, result: res.ok ? parseResult(await res.json(), number) : null };
    } catch (e) {
      return { ...s, result: null };
    } finally {
      clearTimeout(timer);
    }
  }));
  const best = pickResult(found);
  if (best) return best;
  throw new Error(reached
    ? `resultado do concurso ${number} ainda não disponível.`
    : 'não foi possível acessar as fontes. Verifique a internet ou digite as dezenas.');
}
