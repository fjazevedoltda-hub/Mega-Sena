// Aba Conferir: dezenas sorteadas, busca do resultado, placar e ranking.
import { pad2, contestPrizes, missingPrizes, getDrawStatus, drawHappened, isTestDraw, canConfirmDraw, evaluateNumbers, sumPrizes, prizeParts, prizeValue, formatMoney, parseMoney } from './calc.js';
import { EMPTY_DRAWN, noPrizes, isDemoTicket, dropDemo } from './dados.js';
import { $, el, button, escapeHtml, showToast, renderFilterBar, copyText, formatDate, plural } from './ui.js';
import { state, store, commit, saveOrWarn, onRender, onContestChange, hasPhoto, contestTitle } from './nucleo.js';
import { showTicketPhoto } from './tela-cartoes.js';
import { fetchResult } from './resultado.js';

const ORDINAL = ['Primeira', 'Segunda', 'Terceira', 'Quarta', 'Quinta', 'Sexta'];
const drawInputs = [];
const clearedByUser = new Set(); // concursos em que o usuário limpou o sorteio: não preencher sozinho
const lastAuto = new Map();
let searching = false;

export function initConferir() {
  const grid = $('drawInputsGrid');
  for (let i = 0; i < 6; i++) {
    const inp = el('input', { type: 'tel', inputMode: 'numeric', maxLength: 2, className: 'draw-input', placeholder: '--', autocomplete: 'off',
      dataset: { idx: String(i) }, attrs: { 'aria-label': `${ORDINAL[i]} dezena sorteada`, 'aria-describedby': 'drawStatusHint' } });
    inp.addEventListener('input', e => {
      let v = inp.value.replace(/\D/g, '').slice(0, 2);
      if (/^[7-9]$/.test(v) && !/^delete/.test(e.inputType || '')) v = '0' + v; // só pode ser 07, 08 ou 09
      setDigit(i, v);
      if (v.length === 2 && i < 5) drawInputs[i + 1].focus();
    });
    inp.addEventListener('keydown', e => {
      if (e.key === 'Backspace' && !inp.value && i > 0) { e.preventDefault(); drawInputs[i - 1].focus(); }
    });
    inp.addEventListener('blur', () => {
      if (/^[1-9]$/.test(store.contest().drawn[i])) setDigit(i, '0' + store.contest().drawn[i]);
    });
    drawInputs.push(inp);
    grid.append(inp);
  }

  $('btnClearDraw').addEventListener('click', () => {
    const c = store.contest();
    if (!c.drawn.some(Boolean) && !Object.values(c.prizes).some(v => v != null)) return;
    if (drawHappened(c)) clearedByUser.add(c.id); // limpar um teste antes do sorteio não pausa a busca
    Object.assign(c, { drawn: [...EMPTY_DRAWN], ...noPrizes(), source: '', test: false, confirmed: false });
    differs.delete(c.id);
    saveOrWarn();
    render();
    showToast('Dezenas e valores dos prêmios apagados.');
  });
  $('btnConfirmDraw').addEventListener('click', toggleConfirm);
  $('btnFetchResult').addEventListener('click', () => search(true));
  [6, 5, 4].forEach(f => {
    const inp = $(`prize${f}`);
    inp.addEventListener('change', () => {
      const cents = parseMoney(inp.value);
      const bad = Number.isNaN(cents);
      inp.setAttribute('aria-invalid', String(bad));
      if (bad) { showToast('Valor inválido. Use, por exemplo, 58.231,21.'); return; }
      store.contest().prizes[f] = cents;
      saveOrWarn();
      render();
    });
  });
  $('btnCopyWhatsapp').addEventListener('click', copySummary);
  onRender(render);
  onContestChange(() => search(false));
  const tryAuto = () => { if (!document.hidden) search(false); };
  document.addEventListener('visibilitychange', tryAuto);
  setInterval(tryAuto, 60000); // no dia do sorteio, com o app aberto
}

function setFilter(f) {
  state.conferirFilter = f;
  saveOrWarn();
  render();
}
function setDigit(i, v) {
  const c = store.contest();
  c.drawn[i] = v;
  if (c.source) Object.assign(c, noPrizes()); // os valores eram do resultado buscado
  c.source = '';
  c.test = !drawHappened(c);
  c.confirmed = false; // são outros números: vale confirmar de novo
  differs.delete(c.id);
  saveOrWarn();
  render();
}

// ---------- Busca do resultado ----------
// Automática: depois da data, com o sorteio vazio ou só com dezenas de teste.
// O que foi digitado depois do sorteio nunca é trocado sem confirmação.
// Os valores costumam sair depois das dezenas: se faltar o de uma faixa premiada, volta a consultar.
const differs = new Map(); // concurso → dezenas da fonte, quando diferem das digitadas
function needsPrizes(c) {
  const draw = getDrawStatus(c.drawn);
  if (!draw.complete || isTestDraw(c)) return false;
  const set = new Set(draw.nums);
  const mine = state.tickets.filter(t => t.contestId === c.id && !isDemoTicket(t));
  return missingPrizes(sumPrizes(mine.map(t => evaluateNumbers(t.numbers, set))), c.prizes) !== '';
}
// Resultado buscado, mas ainda sem o número de acertadores.
const needsWinners = c => Boolean(c.source) && c.winners[4] == null;

// Resultado digitado à mão: continua sendo comparado com a fonte.
const isManual = c => !c.source && !isTestDraw(c) && getDrawStatus(c.drawn).complete;

const sourceText = r => r.official ? 'Fonte: Caixa.' : `Fonte: ${r.source}, não oficial. Confirme no site da Caixa.`;

function compareWithSource(c, r) {
  if (getDrawStatus(c.drawn).nums.map(pad2).sort().join() !== r.drawn.join()) {
    differs.set(c.id, r.drawn.join(' '));
    render();
    return;
  }
  differs.delete(c.id);
  const manual = !c.source;
  const missing = [6, 5, 4].filter(f => c.prizes[f] == null && r.prizes[f] != null);
  const counts = c.winners[4] == null && r.winners[4] != null;
  if (!manual && !missing.length && !counts) return;
  const note = commit(() => {
    missing.forEach(f => { c.prizes[f] = r.prizes[f]; });
    if (counts) c.winners = { ...r.winners };
    if (manual) Object.assign(c, { source: sourceText(r), confirmed: false });
  });
  if (note !== null) showToast(missing.length || counts ? 'Acertadores e valores dos prêmios preenchidos!' : 'As dezenas digitadas conferem com a fonte consultada.');
}

function toggleConfirm() {
  const c = store.contest();
  if (c.confirmed) {
    if (commit(() => Object.assign(c, { confirmed: false, test: true })) !== null) showToast('As dezenas voltaram a ser um teste.');
    return;
  }
  if (!canConfirmDraw(c)) return;
  if (!confirm(`${c.drawn.join('  ')}\n\nVocê conferiu estas dezenas no site da Caixa?\n\nConfirmar libera os PDFs com acertos e prêmios.`)) return;
  if (commit(() => Object.assign(c, { confirmed: true, test: false })) !== null) showToast('Resultado confirmado. Os PDFs já saem com os acertos.');
}

export async function search(manual) {
  const c = store.contest();
  const isEmpty = () => !c.drawn.some(Boolean) || isTestDraw(c);
  if (!manual) {
    const empty = isEmpty();
    if (!c.number || !c.date || (!empty && !needsPrizes(c) && !needsWinners(c) && !isManual(c)) || clearedByUser.has(c.id) || !navigator.onLine) return;
    if (!drawHappened(c)) return;
    if (Date.now() - (lastAuto.get(c.id) || 0) < (empty ? 3 : 10) * 60000) return;
    lastAuto.set(c.id, Date.now());
  } else if (!c.number) {
    showToast('Informe o número do concurso primeiro (toque no concurso, no topo).');
    return;
  }
  if (searching) return;
  searching = true;
  const btn = $('btnFetchResult');
  btn.disabled = true;
  if (manual) btn.textContent = '⏳ Buscando...';
  try {
    const r = await fetchResult(c.number);
    if (!state.contests.includes(c)) return;
    if (!manual && !isEmpty()) { compareWithSource(c, r); return; }
    const typed = getDrawStatus(c.drawn).nums.map(pad2);
    const isDemo = state.tickets.some(t => t.contestId === c.id && isDemoTicket(t));
    const same = typed.length === 6 && [...typed].sort().join() === r.drawn.join();
    if (manual && !isEmpty() && !same && !isDemo &&
        !confirm(`Resultado encontrado: ${r.drawn.join(' ')}\n\nTrocar as dezenas que estão na tela?`)) return;
    const note = commit(s => {
      if (isDemo) dropDemo(s);
      if (!same || c.test) Object.assign(c, noPrizes()); // valores antigos eram de outras dezenas
      c.drawn = [...r.drawn];
      [6, 5, 4].forEach(f => { c.prizes[f] = r.prizes[f] ?? c.prizes[f]; c.winners[f] = r.winners[f] ?? c.winners[f]; });
      if (r.date) c.date = r.date;
      c.test = false;
      c.confirmed = false;
      c.source = sourceText(r);
    });
    differs.delete(c.id);
    if (note !== null) showToast(`Resultado do concurso ${c.number} preenchido!`);
  } catch (e) {
    if (manual) showToast('Busca: ' + e.message, 6000);
  } finally {
    searching = false;
    btn.disabled = false;
    btn.textContent = '🔎 Buscar resultado';
  }
}

// ---------- Desenho ----------
const showsTest = c => isTestDraw(c) && !state.tickets.some(t => t.contestId === c.id && isDemoTicket(t));

const evaluate = tickets => {
  const draw = getDrawStatus(store.contest().drawn);
  const set = new Set(draw.error ? [] : draw.nums);
  return { draw, items: tickets.map(ticket => ({ ticket, ev: evaluateNumbers(ticket.numbers, set) })) };
};

function renderContestPrizes(c) {
  const box = $('contestPrizes');
  const info = contestPrizes(c);
  box.classList.toggle('hidden', !info && !c.source);
  if (!info) {
    box.replaceChildren(el('h3', { textContent: 'Premiação do concurso' }),
      el('p', { className: 'muted-note', textContent: 'Acertadores e valores pendentes de confirmação pela Caixa.' }));
    return;
  }
  const money = v => v == null ? 'valor pendente' : formatMoney(v).replace(' ', '\u00a0');
  box.replaceChildren(
    el('h3', { textContent: 'Premiação do concurso' }),
    el('dl', {}, ...info.tiers.map(t => el('div', {},
      el('dt', {}, el('strong', { textContent: t.name }), ` (${t.hits}\u00a0acertos)`),
      el('dd', { className: 'count', textContent: t.count == null ? 'pendente' : t.count === 0 ? 'nenhum acertador' : `${t.count.toLocaleString('pt-BR')} ${t.count === 1 ? 'acertador' : 'acertadores'}` }),
      ...(t.count ? [el('dd', { textContent: `${money(t.each)} cada` }), el('dd', { className: 'sum', textContent: `Total ${money(t.total)}` })] : [])))),
    el('p', { className: 'grand' }, el('span', { textContent: 'Prêmio total' }), el('strong', { textContent: money(info.total) })),
    el('p', { className: 'muted-note', textContent: 'Total = acertadores x valor de cada um. Pode diferir em centavos do divulgado.' }));
}

function renderDraw(c, draw) {
  const counts = {};
  c.drawn.forEach(v => { if (v.length === 2) counts[v] = (counts[v] || 0) + 1; });
  drawInputs.forEach((inp, i) => {
    const v = c.drawn[i];
    if (inp.value !== v) inp.value = v;
    const bad = v.length === 2 && (!(Number(v) >= 1 && Number(v) <= 60) || counts[v] > 1);
    inp.classList.toggle('invalid', bad);
    inp.setAttribute('aria-invalid', String(bad));
  });
  $('drawnCountLabel').textContent = `${draw.nums.length} / 6`;
  const pending = c.drawn.some(v => v.length === 1);
  const hint = $('drawStatusHint');
  hint.textContent = draw.error ? 'Atenção: corrija números repetidos ou fora de 01–60.'
    : draw.complete ? 'Conferência completa ativa!'
      : pending ? 'Use 2 números por dezena (ex.: 05)' : 'Digite as 6 dezenas sorteadas (01 a 60)';
  hint.className = draw.error ? 'txt-err' : draw.complete ? 'txt-ok' : '';
  const canConfirm = showsTest(c) && canConfirmDraw(c);
  const note = showsTest(c) ? '🧪 Teste: dezenas digitadas antes do sorteio. O resultado real vai substituí-las.'
    : differs.has(c.id) && !c.source ? `⚠️ A fonte consultada mostra ${differs.get(c.id)}. Confira no site da Caixa; para trocar, toque em Buscar resultado.`
      : c.confirmed ? '✓ Digitado e confirmado por você.' : c.source;
  $('drawSource').textContent = note;
  $('drawSourceRow').classList.toggle('hidden', !note);
  const btn = $('btnConfirmDraw');
  btn.textContent = c.confirmed ? 'Desfazer' : 'É o resultado oficial';
  btn.classList.toggle('undo', c.confirmed);
  btn.classList.toggle('hidden', !canConfirm && !c.confirmed);
  renderContestPrizes(c);
  [6, 5, 4].forEach(f => {
    const inp = $(`prize${f}`);
    if (document.activeElement !== inp) inp.value = c.prizes[f] == null ? '' : formatMoney(c.prizes[f]).replace('R$ ', '');
  });
}

function render() {
  const c = store.contest();
  const { draw, items } = evaluate(store.contestTickets());
  renderDraw(c, draw);

  const groups = state.groups.map(g => {
    const mine = items.filter(x => x.ticket.group === g.id);
    const sum = sumPrizes(mine.map(x => x.ev));
    return { ...g, count: mine.length, sum, win: prizeParts(sum).length > 0, best: Math.max(0, ...mine.map(x => x.ev.hitsCount)) };
  });

  // Faixa "quem ganhou"
  const winners = groups.filter(g => g.win);
  const partial = draw.complete ? (showsTest(c) ? '🧪 Teste — ' : '') : `⏳ Parcial (${draw.nums.length} de 6) — `;
  const banner = $('winnerBanner');
  const has = !draw.error && winners.length > 0;
  banner.className = 'winner-banner ' + (has ? 'has-winner' : 'no-winner');
  banner.textContent = draw.error ? 'Corrija as dezenas em vermelho para conferir.'
    : !draw.nums.length ? 'Digite as dezenas sorteadas acima para ver qual grupo ganhou.'
      : has ? `${partial}🏆 Premiado${winners.length > 1 ? 's' : ''}: ${winners.map(g => `${g.emoji} ${g.label}`).join(', ')}!`
        : draw.complete ? `${partial}Nenhum grupo atingiu 4 ou mais acertos.`
          : `${partial}ainda sem 4 acertos. Complete as 6 dezenas para o resultado final.`;

  $('groupSummaryGrid').replaceChildren(...groups.map(g => {
    const on = state.conferirFilter === g.id;
    const b = button('', 'group-box' + (g.win ? ' awarded' : '') + (on ? ' selected' : ''), () => setFilter(on ? 'todos' : g.id), `grupo-${g.id}`);
    b.setAttribute('aria-pressed', String(on));
    const icons = { Mega: '🏆', Quina: '⭐', Quadra: '🎯' };
    const lines = prizeParts(g.sum).map(p => `${icons[p.split(' ')[1].replace(/s$/, '')]} ${p}`);
    const value = g.win && draw.complete ? prizeValue(g.sum, c.prizes) : null;
    b.innerHTML = `
      <span class="gb-top"><span class="gb-name">${escapeHtml(g.label)}</span><span class="gb-count">${g.count}<span class="sr-only"> cartões</span></span></span>
      <span class="${g.win ? 'gb-badge-win' : 'gb-badge-none'}">${g.win ? 'PREMIADO' : draw.complete ? 'Sem prêmio' : 'Aguardando'}</span>
      <span class="gb-prizes">${g.win ? lines.join('<br>') : '0 prêmios'}</span>
      ${value ? `<span class="gb-value">${formatMoney(value)}</span>` : ''}
      <span class="gb-best">Melhor: <strong>${g.count ? g.best : '-'}</strong> ${g.count ? (g.best === 1 ? 'acerto' : 'acertos') : ''}</span>`;
    return b;
  }));

  renderFilterBar($('conferirFilterBar'), state.groups, state.conferirFilter, setFilter);
  const filtered = items.filter(x => state.conferirFilter === 'todos' || x.ticket.group === state.conferirFilter);
  filtered.sort(byResult);

  const tot = sumPrizes(filtered.map(x => x.ev));
  [['Mega', tot.megas], ['Quina', tot.quinas], ['Quadra', tot.quadras]].forEach(([n, v]) => {
    $('score' + n).textContent = String(v);
    $(`score${n}Box`).classList.toggle('lit', v > 0);
  });
  $('wppFilterLabel').textContent = state.conferirFilter === 'todos' ? 'Todos' : store.group(state.conferirFilter).label;
  $('rankingCountLabel').textContent = plural(filtered.length, 'cartão', 'cartões');

  $('rankingList').replaceChildren(...(filtered.length ? filtered.map(x => rankingCard(x, c, draw)) : [emptyRanking()]));
}

// Mesma ordem no ranking e no resumo do WhatsApp.
const weight = ev => ev.megas * 1e8 + ev.quinas * 1e4 + ev.quadras;
const byResult = (a, b) => b.ev.hitsCount - a.ev.hitsCount || weight(b.ev) - weight(a.ev) ||
  b.ticket.numbers.length - a.ticket.numbers.length || b.ticket.createdAt - a.ticket.createdAt;

function emptyRanking() {
  const d = el('div', { className: 'card empty-state' });
  d.innerHTML = 'Nenhum jogo neste grupo ainda.<br>Toque em <strong>Novo jogo</strong> para adicionar.';
  return d;
}

function rankingCard({ ticket, ev }, contest, draw) {
  const g = store.group(ticket.group);
  const value = ev.isAwarded && draw.complete ? prizeValue(ev, contest.prizes) : null;
  const card = el('article', { className: 'ticket-card' + (ev.tier !== 'none' ? ` winner-${ev.tier}` : '') });
  card.innerHTML = `
    <div class="ticket-head">
      <div class="ticket-title-wrap">
        <h3 class="ticket-name">${escapeHtml(ticket.label)}</h3>
        <div class="tags-row">
          <span class="tag cor-${g.color}">${g.emoji} ${escapeHtml(g.label)}</span>
          <span class="tag tag-size${ticket.numbers.length >= 7 ? ' seven' : ''}">${ticket.numbers.length} dezenas</span>
        </div>
      </div>
      <div class="hits-pill${ev.tier === 'mega' ? ' gold' : ev.hitsCount >= 4 ? ' lit' : ''}">
        <div class="hits-num">${ev.hitsCount}</div>
        <div class="hits-txt">${ev.hitsCount === 1 ? 'acerto' : 'acertos'}</div>
      </div>
    </div>
    <ul class="balls-row" aria-label="Dezenas">${ticket.numbers.map(n => ev.hitsSet.has(n)
      ? `<li class="ball hit">${pad2(n)}<span class="sr-only"> acertou</span></li>`
      : `<li class="ball">${pad2(n)}</li>`).join('')}</ul>
    ${ev.isAwarded ? `<div class="prize-line ${ev.tier}">🏆 Contemplado: ${escapeHtml(ev.prizeText)}${value ? ` = ${formatMoney(value)}` : ''}</div>` : ''}`;
  if (hasPhoto(ticket)) {
    const actions = el('div', { className: 'ticket-actions' });
    actions.append(button('📷 Ver recibo', 'action-chip', () => showTicketPhoto(ticket), `${ticket.id}:foto-ranking`));
    card.append(actions);
  }
  return card;
}

// ---------- WhatsApp ----------
function copySummary() {
  const c = store.contest();
  const draw = getDrawStatus(c.drawn);
  if (draw.error) { showToast('Corrija as dezenas em vermelho antes de copiar.'); return; }
  if (!draw.nums.length) { showToast('Digite as dezenas sorteadas antes de copiar o resumo.'); return; }
  const filter = state.conferirFilter;
  const items = evaluate(store.contestTickets()).items
    .filter(x => filter === 'todos' || x.ticket.group === filter)
    .sort(byResult);
  const tot = sumPrizes(items.map(x => x.ev));
  const value = draw.complete ? prizeValue(tot, c.prizes) : null;

  const lines = [`🍀 *CONFERÊNCIA — ${filter === 'todos' ? 'GERAL (Todos os Grupos)' : store.group(filter).label.toUpperCase()}*`,
    `📅 ${contestTitle(c)}${c.date ? ` (${formatDate(c.date)})` : ''}`];
  if (items.some(x => isDemoTicket(x.ticket))) lines.push('⚠️ *EXEMPLO:* contém jogos de demonstração, não é resultado real.');
  if (showsTest(c)) lines.push('🧪 *TESTE:* dezenas digitadas antes do sorteio. Não é o resultado real.');
  if (!draw.complete) lines.push(`⏳ *RESULTADO PARCIAL:* faltam ${6 - draw.nums.length} dezena(s).`);
  lines.push(`🎱 Dezenas sorteadas: ${draw.nums.map(pad2).join(' - ')}`, `🎟️ Cartões conferidos: ${items.length}`, '');

  const parts = prizeParts(tot);
  if (parts.length) {
    lines.push(draw.complete ? '🏆 *PREMIAÇÃO TOTAL:*' : '🏆 *PREMIAÇÃO ATÉ AGORA:*', ...parts.map(p => `• ${p}`));
    if (value) lines.push(`• Valor: ${formatMoney(value)}`);
  } else {
    lines.push(draw.complete ? '📊 Nenhum cartão premiado (4+ acertos).' : '📊 Nenhum cartão com 4+ acertos até agora.');
  }
  if (filter === 'todos') {
    lines.push('', '📌 *RESUMO POR GRUPO:*');
    state.groups.forEach(g => {
      const mine = items.filter(x => x.ticket.group === g.id);
      const p = prizeParts(sumPrizes(mine.map(x => x.ev)));
      lines.push(`• ${g.label} (${plural(mine.length, 'cartão', 'cartões')}): ${p.length ? `PREMIADO (${p.join(', ')})` : draw.complete ? 'sem prêmio' : 'aguardando'}`);
    });
  }
  const winners = items.filter(x => x.ev.isAwarded);
  if (winners.length) {
    lines.push('', '✅ *CARTÕES CONTEMPLADOS:*', ...winners.map(({ ticket, ev }) =>
      `• ${ticket.label} (${ticket.numbers.length} dez.) — ${ev.hitsCount} acertos (${ev.prizeText}): ${ticket.numbers.map(n => ev.hitsSet.has(n) ? `*${pad2(n)}*` : pad2(n)).join(' ')}`));
  } else if (items.length) {
    lines.push(`Melhor cartão: ${items[0].ticket.label} com ${items[0].ev.hitsCount} acerto(s).`);
  }
  copyText(lines.join('\n'), 'Resumo copiado! Cole no WhatsApp.');
}
