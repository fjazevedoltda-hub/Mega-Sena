// Aba Bolão: participantes, cotas, pagamentos e rateio do prêmio por grupo.
import { poolSummary, missingPrizes, isTestDraw, formatMoney, parseMoney, prizeParts } from './calc.js';
import { newId, isDemoTicket } from './dados.js';
import { $, el, button, field, openModal, closeLayer, showToast, copyText, plural, formatDate } from './ui.js';
import { state, store, commit, saveOrWarn, onRender, contestTitle } from './nucleo.js';
import { buildPoolReport, buildResultReport } from './relatorio.js';
import { deliver, pdfFile, nowText } from './arquivos.js';

const quotasText = n => plural(n, 'cota', 'cotas');

export function initBolao() {
  $('poolGroupSelect').addEventListener('change', e => { state.poolGroup = e.target.value; saveOrWarn(); render(); });
  $('btnAddPerson').addEventListener('click', () => openPerson(null));
  $('btnCopyPool').addEventListener('click', copyPool);
  $('btnPoolPdf').addEventListener('click', openPoolPdf);
  $('btnResultPdf').addEventListener('click', resultPdf);
  $('poolTotal').addEventListener('change', e => {
    const cents = parseMoney(e.target.value);
    const bad = Number.isNaN(cents);
    e.target.setAttribute('aria-invalid', String(bad));
    if (bad) { showToast('Valor inválido. Use, por exemplo, 150,00.'); return; }
    commit(() => { store.editPool(state.poolGroup).totalCents = cents; });
  });
  $('poolOnlyPaid').addEventListener('change', e => {
    const on = e.target.checked;
    commit(() => { store.editPool(state.poolGroup).onlyPaid = on; });
  });
  onRender(render);
}

function current() {
  const c = store.contest();
  const pool = store.pool(state.poolGroup);
  const tickets = store.contestTickets().filter(t => t.group === state.poolGroup && !isDemoTicket(t));
  return { c, pool, tickets, sum: poolSummary(pool, tickets.map(t => t.numbers), c.drawn, c.prizes) };
}

function prizeLine({ c, sum, pool, tickets }, forSharing = false) {
  if (!tickets.length) return 'Este grupo ainda não tem jogos neste concurso.';
  if (!sum.drawComplete) return 'O rateio aparece quando as 6 dezenas sorteadas estiverem preenchidas.';
  if (!sum.hasPrize) return 'Nenhum prêmio neste concurso.';
  const parts = `${isTestDraw(c) ? 'Teste — ' : ''}${prizeParts(sum.won).join(' + ')}`;
  const nobody = pool.onlyPaid && pool.people.length > 0 && !pool.people.some(p => p.paid);
  if (sum.prizeCents != null) return `🏆 ${parts}: ${formatMoney(sum.prizeCents)}${nobody ? '. Ninguém está marcado como pago, então o prêmio não foi dividido.' : ''}`;
  return forSharing ? `🏆 ${parts}. Valor pendente de confirmação.`
    : `🏆 ${parts}. Falta o valor ${missingPrizes(sum.won, c.prizes)}: preencha em Conferir.`;
}

function render() {
  const data = current();
  const { pool, tickets, sum } = data;
  $('poolGroupSelect').replaceChildren(...state.groups.map(g =>
    el('option', { value: g.id, textContent: `${g.emoji} ${g.label}`, selected: g.id === state.poolGroup })));
  $('poolStats').replaceChildren(...[
    ['Cartões', String(tickets.length)], ['Cotas', String(sum.quotas)], ['Total', formatMoney(sum.costCents)],
    ['Pago', formatMoney(sum.paidCents)], ['A receber', formatMoney(sum.quotas ? sum.costCents - sum.paidCents : 0)]
  ].map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));
  if (document.activeElement !== $('poolTotal')) $('poolTotal').value = pool.totalCents == null ? '' : formatMoney(pool.totalCents).replace('R$ ', '');
  $('poolTotal').placeholder = `Automático: ${formatMoney(sum.autoCents)}`;
  $('poolOnlyPaid').checked = pool.onlyPaid;
  $('poolPrize').textContent = prizeLine(data);
  $('poolPrize').className = 'winner-banner ' + (sum.drawComplete && sum.hasPrize ? 'has-winner' : 'no-winner');
  $('peopleCount').textContent = plural(pool.people.length, 'pessoa', 'pessoas');
  $('peopleList').replaceChildren(...(sum.rows.length ? sum.rows.map((r, i) => personCard(r, pool.people[i], sum))
    : [el('div', { className: 'card empty-state', textContent: 'Nenhum participante ainda.' })]));
  $('btnCopyPool').disabled = !pool.people.length;
  $('btnPoolPdf').disabled = !pool.people.length;
  $('btnResultPdf').disabled = !pool.people.length;
}

function personCard(r, person, sum) {
  const id = `pago-${r.id}`;
  const paid = el('input', { type: 'checkbox', id, checked: r.paid, dataset: { focus: id } });
  paid.addEventListener('change', () => commit(() => { person.paid = paid.checked; }));
  const edit = button('✏️ Editar', 'action-chip', () => openPerson(person), `${r.id}:editar`);
  edit.setAttribute('aria-label', `Editar ${r.name}`);
  const del = button('🗑️ Excluir', 'action-chip danger', () => {
    if (!confirm(`Excluir ${r.name} do bolão?`)) return;
    if (commit(() => { const p = store.editPool(state.poolGroup); p.people = p.people.filter(x => x !== person); }) !== null) showToast('Participante excluído.');
  }, `${r.id}:excluir`);
  del.setAttribute('aria-label', `Excluir ${r.name}`);
  const node = el('article', { className: 'ticket-card person' + (r.paid ? ' paid' : '') },
    el('h3', { className: 'ticket-name', textContent: r.name }),
    el('div', { className: 'person-line', textContent: `${quotasText(r.quotas)} · ${formatMoney(r.owesCents)}` }));
  if (sum.drawComplete && sum.prizeCents) {
    node.append(el('div', { className: 'prize-line quina', textContent: r.shareCents ? `🏆 Recebe ${formatMoney(r.shareCents)}` : 'Sem direito ao prêmio (não pagou)' }));
  }
  node.append(el('div', { className: 'ticket-actions' },
    el('label', { className: 'check-label', htmlFor: id }, paid, r.paid ? 'Pagou' : 'Não pagou'), edit, del));
  return node;
}

function openPerson(person) {
  const wrap = el('div');
  const name = field('Nome', el('input', { type: 'text', className: 'text-input', maxLength: 60, value: person ? person.name : '', autocomplete: 'off' }), wrap);
  const quotas = field('Número de cotas', el('input', { type: 'text', inputMode: 'numeric', className: 'text-input', maxLength: 3, value: String(person ? person.quotas : 1) }), wrap);
  const save = again => {
    const n = Number(quotas.value.trim());
    if (!name.value.trim()) { showToast('Digite o nome do participante.'); name.focus(); return; }
    if (!Number.isInteger(n) || n < 1 || n > 999) { showToast('Cotas: use um número inteiro de 1 a 999.'); quotas.focus(); return; }
    const data = { name: name.value.trim(), quotas: n };
    const note = commit(() => {
      if (person) Object.assign(person, data);
      else store.editPool(state.poolGroup).people.push({ id: newId('p'), ...data, paid: false });
    });
    if (note === null) { closeLayer(); return; }
    showToast(person ? 'Participante atualizado!' : `${data.name} entrou no bolão!`);
    if (again) { name.value = ''; quotas.value = '1'; name.focus(); } else closeLayer();
  };
  wrap.append(button(person ? 'Salvar alterações' : 'Adicionar', 'btn btn-primary', () => save(false)));
  if (!person) wrap.append(button('Adicionar e incluir outro', 'btn btn-secondary', () => save(true)));
  openModal(person ? 'Editar participante' : 'Novo participante', wrap);
}

function copyPool() {
  const data = current();
  const { c, tickets, sum } = data;
  const g = store.group(state.poolGroup);
  const lines = [`${g.emoji} *BOLÃO ${g.label.toLocaleUpperCase('pt-BR')}*`, `📅 ${contestTitle(c)}`,
    `🎟️ ${plural(tickets.length, 'cartão', 'cartões')} • Total ${formatMoney(sum.costCents)}`,
    `👥 ${plural(sum.rows.length, 'pessoa', 'pessoas')} • ${quotasText(sum.quotas)}`,
    ...(sum.drawComplete && isTestDraw(c) ? ['🧪 *TESTE:* dezenas digitadas antes do sorteio. Não é o resultado real.'] : []), ''];
  const withPrize = sum.drawComplete && sum.prizeCents;
  if (sum.drawComplete) lines.push(prizeLine(data, true), '');
  sum.rows.forEach(r => lines.push(`${r.paid ? '✅' : '⏳'} ${r.name} — ${quotasText(r.quotas)}, ${formatMoney(r.owesCents)}${r.paid ? ' (pago)' : ' (a pagar)'}${withPrize ? (r.shareCents ? ` → recebe *${formatMoney(r.shareCents)}*` : ' → sem direito ao prêmio') : ''}`));
  copyText(lines.join('\n'), 'Resumo do bolão copiado! Cole no WhatsApp.');
}

// ---------- PDF ----------
function openPoolPdf() {
  const { c, tickets, sum } = current();
  const g = store.group(state.poolGroup);
  const wrap = el('div');
  const show = el('input', { type: 'checkbox', id: 'poolPdfPaid', checked: true });
  wrap.append(
    el('p', { className: 'muted-note', textContent: `Bolão ${g.label}, ${contestTitle(c)}: ${plural(sum.rows.length, 'participante', 'participantes')}, cotas, valores e ${tickets.length ? plural(tickets.length, 'cartão', 'cartões') : 'nenhum jogo ainda'}.` }),
    el('label', { className: 'check-label', htmlFor: 'poolPdfPaid' }, show, 'Mostrar quem já pagou'),
    el('p', { className: 'muted-note', textContent: 'Desmarque se for enviar a todos e não quiser expor quem falta pagar.' }),
    button('Gerar PDF', 'btn btn-primary', () => {
      closeLayer();
      const bytes = buildPoolReport({
        label: g.label, sum, showPaid: show.checked,
        tickets: [...tickets].sort((a, b) => a.createdAt - b.createdAt),
        contestTitle: contestTitle(c), dateText: formatDate(c.date),
        drawn: isTestDraw(c) ? null : c.drawn, // dezenas de teste não entram
        generatedAt: nowText()
      });
      deliver(pdfFile(bytes, 'bolao', c.number && `concurso-${c.number}`, g.label), () => showToast('PDF pronto!'));
    }));
  openModal('PDF do bolão', wrap);
}

function resultPdf() {
  const { c, pool, tickets, sum } = current();
  if (!tickets.length) { showToast('Este grupo ainda não tem jogos neste concurso.'); return; }
  if (!sum.drawComplete || isTestDraw(c)) {
    showToast('Disponível depois do sorteio, com as 6 dezenas preenchidas em Conferir. Dezenas de teste não valem.', 5000);
    return;
  }
  if (sum.hasPrize && pool.onlyPaid && pool.people.some(p => !p.paid) &&
      !confirm('Quem não pagou aparecerá como "sem direito" no PDF. Gerar assim mesmo?')) return;
  const g = store.group(state.poolGroup);
  const bytes = buildResultReport({
    label: g.label, tickets, sum, prizes: c.prizes, drawn: c.drawn,
    contestTitle: contestTitle(c), dateText: formatDate(c.date), generatedAt: nowText(),
    warning: c.source.includes('não oficial') ? 'Resultado de fonte não oficial. Confirme no site da Caixa.' : ''
  });
  deliver(pdfFile(bytes, 'resultado', c.number && `concurso-${c.number}`, g.label), () => showToast('PDF pronto!'));
}
