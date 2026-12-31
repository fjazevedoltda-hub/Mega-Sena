// Escolha, criação e edição de concursos.
import { newContest, isDemoTicket, EMPTY_DRAWN } from './dados.js';
import { $, el, button, field, openModal, closeLayer, showToast, formatDate, plural } from './ui.js';
import { state, store, commit, onRender, cleanPhotos, countGames, contestTitle } from './nucleo.js';

export function initConcursos() {
  $('contestBtn').addEventListener('click', openList);
  onRender(() => {
    const c = store.contest();
    const n = store.contestTickets().length;
    $('headerCountPill').textContent = countGames(n);
    $('contestLabel').textContent = [c.number ? `Concurso ${c.number}` : 'Sem número', c.name, formatDate(c.date)].filter(Boolean).join(' · ');
  });
}

const byNewest = (a, b) => Number(b.number || 0) - Number(a.number || 0);

function openList() {
  const wrap = el('div');
  const active = store.contest();
  [...state.contests].sort(byNewest).forEach(c => {
    const n = state.tickets.filter(t => t.contestId === c.id).length;
    const b = button('', 'contest-option' + (c === active ? ' active' : ''), () => {
      const note = commit(s => { s.activeContestId = c.id; });
      closeLayer();
      if (note !== null) showToast(`Agora em: ${contestTitle(c)}.`);
    });
    if (c === active) b.setAttribute('aria-current', 'true');
    b.append(el('strong', { textContent: contestTitle(c) }),
      el('span', { textContent: [formatDate(c.date), countGames(n), c === active ? 'aberto agora' : ''].filter(Boolean).join(' · ') }));
    wrap.append(b);
  });
  wrap.append(
    button('+ Novo concurso', 'btn btn-primary', () => openForm(null)),
    button('Editar concurso aberto', 'btn btn-secondary', () => openForm(active)));
  openModal('Concursos', wrap);
}

function openForm(contest) {
  const wrap = el('div');
  const next = Math.max(0, ...state.contests.map(c => Number(c.number) || 0)) + 1;
  const num = field('Número do concurso', el('input', { className: 'text-input', inputMode: 'numeric', maxLength: 5, value: contest ? contest.number : String(next) }), wrap);
  const name = field('Nome', el('input', { className: 'text-input', maxLength: 40, value: contest ? contest.name : 'Mega-Sena' }), wrap);
  const date = field('Data do sorteio (opcional)', el('input', { className: 'text-input', type: 'date', value: contest ? contest.date : '' }), wrap);

  wrap.append(button(contest ? 'Salvar alterações' : 'Criar e abrir', 'btn btn-primary', () => {
    const number = num.value.trim();
    if (!/^[1-9]\d{0,4}$/.test(number)) { showToast('Digite o número do concurso, só com algarismos.'); num.focus(); return; }
    if (state.contests.some(c => c !== contest && c.number === number)) { showToast(`O concurso ${number} já existe.`); num.focus(); return; }
    const fields = { number, name: name.value.trim() || 'Mega-Sena', date: date.value };
    const note = commit(s => {
      if (contest) {
        // Trocar o número invalida o resultado que veio do número antigo.
        if (contest.confirmed && contest.date !== fields.date) Object.assign(contest, { confirmed: false, test: true });
        if (contest.number !== number && (contest.source || contest.confirmed)) {
          Object.assign(contest, { drawn: [...EMPTY_DRAWN], prizes: { 6: null, 5: null, 4: null }, source: '', test: false, confirmed: false });
        }
        Object.assign(contest, fields);
      } else {
        const c = newContest(fields);
        s.contests.push(c);
        s.activeContestId = c.id;
      }
    });
    closeLayer();
    if (note !== null) showToast(contest ? 'Concurso atualizado!' : `Concurso ${number} criado e aberto.`);
  }));

  if (contest && state.contests.length > 1) {
    wrap.append(button('Excluir concurso', 'btn btn-danger', () => {
      const n = state.tickets.filter(t => t.contestId === contest.id && !isDemoTicket(t)).length;
      if (!confirm(`Excluir ${contestTitle(contest)}?\n\n${n ? `${plural(n, 'jogo será apagado', 'jogos serão apagados')}, e também o bolão deste concurso. ` : ''}Esta ação não pode ser desfeita.`)) return;
      const note = commit(s => {
        s.tickets = s.tickets.filter(t => t.contestId !== contest.id);
        s.contests = s.contests.filter(c => c.id !== contest.id);
        s.activeContestId = [...s.contests].sort(byNewest)[0].id;
      });
      closeLayer();
      if (note !== null) { showToast('Concurso excluído.'); cleanPhotos(); }
    }));
  }
  closeLayer();
  openModal(contest ? 'Editar concurso' : 'Novo concurso', wrap);
}
