// Aba Cartões: busca, edição, troca de grupo, recibo e exclusão.
import { pad2, isTestDraw, sourceWarning, parseNumberString, validateNumbers } from './calc.js';
import { newId, isDemoTicket } from './dados.js';
import { $, el, button, field, escapeHtml, openModal, closeLayer, showToast, formatDezenasField, renderFilterBar, plural, formatDate } from './ui.js';
import { state, store, commit, saveOrWarn, confirmUnusual, onRender, hasPhoto, loadPhoto, cleanPhotos, contestTitle } from './nucleo.js';
import { openViewer } from './visor.js';
import { buildReport } from './relatorio.js';
import { deliver, pdfFile, nowText } from './arquivos.js';

export function initCartoes() {
  $('searchTicketsInput').addEventListener('input', render);
  $('btnPdf').addEventListener('click', openPdf);
  onRender(render);
}

// ---------- PDF por grupo ----------
function openPdf() {
  const c = store.contest();
  const sections = state.groups.map(g => ({
    id: g.id, label: g.label,
    tickets: store.contestTickets().filter(t => t.group === g.id && !isDemoTicket(t)).sort((a, b) => a.createdAt - b.createdAt)
  })).filter(x => x.tickets.length);
  if (!sections.length) { showToast('Nenhum jogo seu neste concurso para gerar o PDF.'); return; }

  const total = sections.reduce((a, x) => a + x.tickets.length, 0);
  const wrap = el('div');
  wrap.append(el('p', { className: 'muted-note', textContent: `Jogos de ${contestTitle(c)}, em formato econômico para impressão.` }));
  const pick = field('Quais jogos?', el('select', { className: 'text-input' },
    el('option', { value: 'todos', textContent: `Todos os grupos (${plural(total, 'cartão', 'cartões')})` }),
    ...sections.map(x => el('option', { value: x.id, textContent: `Só ${x.label} (${plural(x.tickets.length, 'cartão', 'cartões')})`, selected: x.id === state.cartoesFilter }))), wrap);
  const separate = el('input', { type: 'checkbox', id: 'pdfSeparate' });
  if (sections.length > 1) wrap.append(el('label', { className: 'check-label', htmlFor: 'pdfSeparate' }, separate, 'Cada grupo em uma folha separada'));
  wrap.append(button('Gerar PDF', 'btn btn-primary', () => {
    const chosen = pick.value === 'todos' ? sections : sections.filter(x => x.id === pick.value);
    closeLayer();
    const bytes = buildReport({
      contestTitle: contestTitle(c), dateText: formatDate(c.date), sections: chosen, separate: separate.checked,
      warning: sourceWarning(c),
      drawn: isTestDraw(c) ? null : c.drawn, // dezenas de teste não entram antes do sorteio
      generatedAt: nowText()
    });
    deliver(pdfFile(bytes, 'jogos', c.number && `concurso-${c.number}`, pick.value === 'todos' ? 'todos os grupos' : chosen[0].label), () => showToast('PDF pronto!'));
  }));
  openModal('PDF dos jogos', wrap);
}

export async function showTicketPhoto(t) {
  const src = await loadPhoto(t);
  if (!src) { showToast('A foto deste recibo não está neste aparelho.'); return; }
  openViewer(src, t.label, [{ label: t.label, numbers: t.numbers.map(pad2).join(' ') }]);
}

function matches(t, q) {
  if (!q) return true;
  if (t.label.toLocaleLowerCase('pt-BR').includes(q)) return true;
  const nums = /^[\d\s,.-]+$/.test(q) ? parseNumberString(q) : [];
  return nums.length > 0 && nums.every(n => t.numbers.includes(n));
}

function render() {
  renderFilterBar($('cartoesFilterBar'), state.groups, state.cartoesFilter, f => {
    state.cartoesFilter = f;
    saveOrWarn();
    render();
  });
  const q = $('searchTicketsInput').value.trim().toLocaleLowerCase('pt-BR');
  const list = store.contestTickets().filter(t => (state.cartoesFilter === 'todos' || t.group === state.cartoesFilter) && matches(t, q));
  const by = n => list.filter(t => t.numbers.length === n).length;
  const more = list.length - by(6) - by(7);
  $('cartoesStatsLeft').textContent = plural(list.length, 'cartão', 'cartões');
  $('cartoesStatsRight').textContent = `${by(6)} de 6 dez. • ${by(7)} de 7 dez.${more ? ` • ${more} de 8+` : ''}`;
  $('cartoesList').replaceChildren(...(list.length ? list.map(card)
    : [el('div', { className: 'card empty-state', textContent: 'Nenhum cartão encontrado com esse filtro.' })]));
}

function card(t) {
  const g = store.group(t.group);
  const node = el('article', { className: 'ticket-card' });
  node.innerHTML = `
    <h3 class="ticket-name">${escapeHtml(t.label)}</h3>
    <div class="tags-row">
      <span class="tag cor-${g.color}">${g.emoji} ${escapeHtml(g.label)}</span>
      <span class="tag tag-size${t.numbers.length >= 7 ? ' seven' : ''}">${t.numbers.length} dezenas</span>
    </div>
    <ul class="balls-row" aria-label="Dezenas">${t.numbers.map(n => `<li class="ball">${pad2(n)}</li>`).join('')}</ul>`;
  const actions = el('div', { className: 'ticket-actions' });
  const add = (text, name, danger, fn) => {
    const b = button(text, 'action-chip' + (danger ? ' danger' : ''), fn, `${t.id}:${name}`);
    b.setAttribute('aria-label', `${text.replace(/^\S+ /, '')}: ${t.label}`);
    actions.append(b);
  };
  if (hasPhoto(t)) add('📷 Ver recibo', 'foto', false, () => showTicketPhoto(t));
  add('✏️ Editar', 'editar', false, () => openEdit(t));
  add('🗑️ Excluir', 'excluir', true, () => {
    if (!confirm(`Excluir o cartão "${t.label}"?`)) return;
    if (commit(s => { s.tickets = s.tickets.filter(x => x !== t); }) === null) return;
    showToast('Cartão excluído.');
    cleanPhotos();
  });
  node.append(actions);
  return node;
}

function openEdit(t) {
  const wrap = el('div');
  const name = field('Nome do cartão', el('input', { type: 'text', className: 'text-input', value: t.label, maxLength: 80 }), wrap);
  const group = field('Grupo', el('select', { className: 'text-input' },
    ...state.groups.map(g => el('option', { value: g.id, textContent: `${g.emoji} ${g.label}`, selected: g.id === t.group }))), wrap);
  let contest = null;
  if (state.contests.length > 1) {
    contest = field('Concurso', el('select', { className: 'text-input' },
      ...state.contests.map(c => el('option', { value: c.id, textContent: contestTitle(c), selected: c.id === t.contestId }))), wrap);
  }
  const nums = field('Dezenas (6 a 20 números de 01 a 60)', el('input', { type: 'text', inputMode: 'numeric', className: 'text-input nums', value: t.numbers.map(pad2).join(' ') }), wrap);
  nums.addEventListener('input', e => formatDezenasField(nums, e));

  wrap.append(button('Salvar alterações', 'btn btn-primary', () => {
    const check = validateNumbers(parseNumberString(nums.value));
    if (!check.valid) { showToast(check.reason); return; }
    const label = name.value.trim() || t.label;
    const contestId = contest ? contest.value : t.contestId;
    const changed = check.sorted.join() !== t.numbers.join();
    if ((changed || contestId !== t.contestId) && !confirmUnusual([{ label, numbers: check.sorted }], { ignoreId: t.id, contestId })) return;
    const note = commit(() => {
      if (changed && isDemoTicket(t)) t.id = newId('t'); // exemplo editado vira jogo do usuário
      Object.assign(t, { label, group: group.value, contestId, numbers: check.sorted });
    });
    closeLayer();
    if (note !== null) showToast('Cartão atualizado!' + note);
  }));
  openModal('Editar cartão', wrap);
}
