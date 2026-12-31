// Leitura do recibo pelo Gemini.
import { GEMINI_MODELS } from './dados.js';

const TIMEOUT_MS = 60000;
const PROMPT = [
  'Você é um leitor especialista em comprovantes/recibos impressos da loteria Mega-Sena / Mega da Virada (Caixa Econômica Federal, Brasil).',
  'Analise a imagem e extraia os jogos apostados. Cada jogo tem de 6 a 20 dezenas (números inteiros entre 1 e 60).',
  'NÃO confunda com dezenas: número do concurso, data, hora, terminal, código de barras, autenticação, valor em reais, quantidade de cotas, telefone e cabeçalhos.',
  'Se houver mais de um jogo (ex: Jogo A, B, C) no mesmo bilhete, retorne cada jogo separado na lista. Um jogo com muitas dezenas pode ocupar mais de uma linha.',
  'NUNCA invente, corrija ou omita dezenas: se uma dezena estiver ilegível, coloque 0 na posição dela.',
  'Informe também o número do concurso impresso no recibo, ou null se não estiver legível ou se houver mais de um.',
  'Retorne APENAS um JSON válido no formato exato: {"concurso": 1234, "jogos": [[5, 14, 23, 38, 47, 56], [1, 12, 22, 31, 40, 50, 60]]}.',
  'Se não houver nenhum jogo legível, retorne {"concurso": null, "jogos": []}.'
].join(' ');

export function errorMessage(status, apiMsg) {
  if (status === 400 && /api key/i.test(apiMsg)) return 'chave da API inválida (confira em Ajustes).';
  if (status === 401 || status === 403) return 'chave sem permissão para a API do Gemini.';
  if (status === 404) return 'nenhum modelo disponível para esta chave.';
  if (status === 429) return 'limite de uso da chave atingido; tente mais tarde.';
  if (status >= 500) return 'serviço do Google instável; tente de novo em instantes.';
  return `erro HTTP ${status}${apiMsg ? ` (${apiMsg.slice(0, 90)})` : ''}.`;
}

// Limite de tempo + outro modelo quando o escolhido não existe mais (404), está sem cota (429) ou
// sobrecarregado (500/503). "model" é o que vale lembrar: só muda se o escolhido deixou de existir.
async function request(key, preferred, body, controller = new AbortController()) {
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, TIMEOUT_MS);
  let gone = false;
  let failure = null;
  const models = [preferred, ...GEMINI_MODELS.filter(m => m !== preferred)];
  try {
    for (let i = 0; i < models.length; i++) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(models[i])}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      if (res.ok) return { model: gone ? models[i] : preferred, data: await res.json() };
      if (i === 0) gone = res.status === 404;
      let apiMsg = '';
      try { apiMsg = (await res.json()).error.message || ''; } catch (e) { /* sem detalhe */ }
      // O motivo mais útil é o primeiro que não seja "modelo não existe".
      if (!failure || failure.status === 404) {
        failure = Object.assign(new Error(errorMessage(res.status, apiMsg)), { friendly: true, status: res.status });
      }
      if (![404, 429, 500, 503].includes(res.status)) throw failure;
    }
    throw failure;
  } catch (err) {
    if (timedOut) throw new Error('a IA demorou demais para responder.');
    if (err.friendly) throw err;
    throw new Error('sem conexão com o serviço do Google.');
  } finally {
    clearTimeout(timer);
  }
}

// Valor estranho vira 0 (inválido) para o usuário corrigir — nunca é descartado em silêncio.
export function parseAnswer(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts.filter(p => !p.thought).map(p => p.text || '').join('');
  let parsed;
  try {
    const m = text.match(/\{[\s\S]*\}/);
    parsed = JSON.parse(m ? m[0] : text);
  } catch (e) {
    throw new Error('a resposta da IA veio incompleta; tente outra foto.');
  }
  const games = (Array.isArray(parsed?.jogos) ? parsed.jogos : [])
    .filter(a => Array.isArray(a) && a.length > 0)
    .map(a => a.map(x => {
      const n = Number(x);
      return Number.isInteger(n) && n > 0 && n <= 99 ? n : 0;
    }));
  const c = String(parsed?.concurso ?? '').trim();
  return { games, contest: /^\d{3,5}$/.test(c) ? c : '' };
}

export async function readReceipt(key, model, dataUrl, controller) {
  const res = await request(key, model, {
    contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: 'image/jpeg', data: dataUrl.split(',')[1] } }] }],
    generationConfig: { responseMimeType: 'application/json' }
  }, controller);
  return { model: res.model, ...parseAnswer(res.data) };
}

export async function testKey(key, model) {
  return (await request(key, model, { contents: [{ parts: [{ text: 'Responda apenas OK' }] }] })).model;
}
