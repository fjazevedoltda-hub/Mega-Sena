// Cadastro, edição e exclusão de grupos.
import { GROUP_EMOJIS, addGroup, removeGroup, groupNameProblem, isDemoTicket } from './dados.js';
import { $, el, button, field, openModal, closeLayer, showToast, syncChoice, plural } from './ui.js';
import { state, commit, onRender, cleanPhotos } from './nucleo.js';

const gamesOf = id => state.tickets.filter(t => t.group === id && !isDemoTicket(t)).length;
const peopleOf = id => state.contests.reduce((a, c) => a + (c.pools[id] ? c.pools[id].people.length : 0), 0);

export function initGrupos() {
  $('btnAddGroup').addEventListener('click', () => openGroupForm(null));
  onRender(() => {
    $('groupsList').replaceChildren(...state.groups.map(g => {
      const edit = button('✏️ Editar', 'action-chip', () => openGroupForm(g), `grupo-editar:${g.id}`);
      edit.setAttribute('aria-label', `Editar grupo ${g.label}`);
      const del = button('🗑️ Excluir', 'action-chip danger', () => askRemove(g), `grupo-excluir:${g.id}`);
      del.setAttribute('aria-label', `Excluir grupo ${g.label}`);
      return el('li', { className: 'group-row' },
        el('span', { className: `tag cor-${g.color}`, textContent: `${g.emoji} ${g.label}` }),
        el('span', { className: 'muted-note grow', textContent: plural(gamesOf(g.id), 'jogo', 'jogos') }), edit, del);
    }));
  });
}

export function openGroupForm(group, onCreated) {
  const wrap = el('div');
  const name = field('Nome do grupo', el('input', { type: 'text', className: 'text-input', maxLength: 20, placeholder: 'Ex: Futebol', value: group ? group.label : '' }), wrap);
  let emoji = group ? group.emoji : '👥';
  const picker = el('div', { className: 'emoji-grid', attrs: { role: 'group', 'aria-label': 'Símbolo do grupo' } });
  const sync = () => syncChoice([...picker.children], b => b.textContent === emoji);
  GROUP_EMOJIS.forEach(e => picker.append(button(e, 'emoji-btn', () => { emoji = e; sync(); })));
  sync();
  wrap.append(el('div', { className: 'field-label', textContent: 'Símbolo' }), picker,
    button(group ? 'Salvar alterações' : 'Criar grupo', 'btn btn-primary', () => {
      const problem = groupNameProblem(state.groups, name.value, group && group.id);
      if (problem) { showToast(problem); name.focus(); return; }
      let created = null;
      const note = commit(s => {
        if (group) Object.assign(group, { label: name.value.trim(), emoji });
        else created = addGroup(s, name.value, emoji);
      });
      closeLayer();
      if (note === null) return;
      if (created && onCreated) onCreated(created);
      showToast(group ? 'Grupo atualizado!' : `Grupo "${created.label}" criado!`);
    }));
  openModal(group ? 'Editar grupo' : 'Novo grupo', wrap);
}

function askRemove(g) {
  if (state.groups.length < 2) { showToast('É preciso ter pelo menos um grupo. Crie outro antes de excluir este.'); return; }
  const games = gamesOf(g.id);
  const people = peopleOf(g.id);
  const poolNote = people ? ` O bolão deste grupo (${plural(people, 'participante', 'participantes')}) também será apagado.` : '';
  const finish = moveTo => {
    const note = commit(s => removeGroup(s, g.id, moveTo));
    closeLayer();
    if (note !== null) { showToast(`Grupo "${g.label}" excluído.`); cleanPhotos(); }
  };
  if (!games) {
    if (confirm(`Excluir o grupo "${g.label}"?${poolNote}`)) finish(null);
    return;
  }
  const wrap = el('div');
  wrap.append(el('p', { className: 'muted-note', textContent: `Este grupo tem ${plural(games, 'jogo', 'jogos')}, somando todos os concursos.${poolNote}` }));
  const sel = field('Mover os jogos para', el('select', { className: 'text-input' },
    ...state.groups.filter(x => x.id !== g.id).map(x => el('option', { value: x.id, textContent: `${x.emoji} ${x.label}` }))), wrap);
  wrap.append(
    button('Mover os jogos e excluir o grupo', 'btn btn-primary', () => finish(sel.value)),
    button(`Excluir o grupo e apagar ${plural(games, 'jogo', 'jogos')}`, 'btn btn-danger', () => {
      if (confirm(`Apagar definitivamente ${plural(games, 'jogo', 'jogos')} do grupo "${g.label}"?`)) finish(null);
    }),
    button('Cancelar', 'btn btn-secondary', closeLayer));
  openModal(`Excluir "${g.label}"`, wrap);
}
