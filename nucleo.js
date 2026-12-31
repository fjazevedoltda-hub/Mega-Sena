// Liga os dados à tela: estado único, gravação com aviso e redesenho.
import { comb, pad2, formatMoney, PRECO_JOGO_CENTAVOS } from './calc.js';
import { createStore, isDemoTicket, newId } from './dados.js';
import { putPhoto, getPhoto, listPhotoIds, deletePhotos } from './fotos.js';
import { showToast, keepingFocus, plural } from './ui.js';

export const store = createStore({
  getItem: k => localStorage.getItem(k),
  setItem: (k, v) => localStorage.setItem(k, v),
  removeItem: k => localStorage.removeItem(k)
});
export const state = store.state;

const renderers = [];
export const onRender = fn => renderers.push(fn);
export const renderAll = () => keepingFocus(() => renderers.forEach(fn => fn()));

const contestListeners = [];
export const onContestChange = fn => contestListeners.push(fn);
export const contestChanged = () => contestListeners.forEach(fn => fn());

// Retorna null se não gravou (nada muda na tela), ou um texto extra para o aviso ('' normalmente).
export function commit(change) {
  const activeBefore = store.contest().id;
  const res = store.commit(change);
  if (res.conflict) { syncFromStorage(true); return null; }
  renderAll();
  if (store.contest().id !== activeBefore) contestChanged();
  if (!res.ok) {
    alert(store.blocked
      ? 'NÃO FOI SALVO.\n\nHá dados danificados aguardando decisão: baixe e descarte a cópia em Ajustes e tente de novo.'
      : 'NÃO FOI SALVO.\n\nA memória do navegador está cheia ou bloqueada. Exporte um backup em Ajustes e exclua cartões que não precisa.');
    return null;
  }
  return res.photosRemoved ? ` Memória cheia: ${res.photosRemoved} foto(s) antiga(s) removida(s).` : '';
}

// Relê os dados quando outra aba ou janela do app gravou algo.
export function syncFromStorage(lostAction) {
  if (!store.changedElsewhere()) return;
  store.load();
  renderAll();
  contestChanged();
  showToast(lostAction ? 'Os dados mudaram em outra janela do app. A tela foi atualizada: repita a última ação.' : 'Dados atualizados a partir de outra janela do app.', 5000);
}

// Para gravações secundárias (dezenas, preferências): avisa se falhar, sem interromper.
export function saveOrWarn() {
  const { ok, conflict } = store.save();
  if (conflict) syncFromStorage(true);
  else if (!ok) showToast('⚠️ Não foi possível salvar na memória do navegador. Faça um backup.', 5000);
  return ok;
}

// Confirma situações incomuns antes de salvar: apostas grandes e jogos repetidos no concurso.
export function confirmUnusual(items, { ignoreId, contestId = store.contest().id } = {}) {
  for (const it of items) {
    const n = it.numbers.length;
    if (n >= 8) {
      const jogos = comb(n, 6);
      if (!confirm(`"${it.label}" tem ${n} dezenas, uma aposta de ${jogos.toLocaleString('pt-BR')} jogos (${formatMoney(jogos * PRECO_JOGO_CENTAVOS)}).\n\nEstá igual ao recibo?`)) return false;
    }
  }
  const seen = new Map();
  state.tickets.forEach(t => {
    if (t.contestId === contestId && t.id !== ignoreId && !isDemoTicket(t)) {
      seen.set(t.numbers.join(' '), `${t.label}, ${store.group(t.group).label}`);
    }
  });
  const dups = [];
  items.forEach(it => {
    const key = it.numbers.join(' ');
    if (seen.has(key)) dups.push(`• ${it.numbers.map(pad2).join(' ')} (${seen.get(key)})`);
    else seen.set(key, it.label);
  });
  if (!dups.length) return true;
  const extra = dups.length > 5 ? `\n… e mais ${dups.length - 5}` : '';
  return confirm(`Dezenas já cadastradas neste concurso:\n${dups.slice(0, 5).join('\n')}${extra}\n\nOK = salvar mesmo assim\nCancelar = voltar sem salvar`);
}

// ---------- Fotos ----------
const pendingPhotos = new Set(); // gravadas, mas ainda não ligadas a um cartão

export async function savePhoto(dataUrl) {
  const id = newId('f');
  pendingPhotos.add(id);
  try {
    await putPhoto(id, dataUrl);
    return id;
  } catch (e) {
    pendingPhotos.delete(id);
    return null;
  }
}
export const photoLinked = id => pendingPhotos.delete(id);
export const hasPhoto = t => Boolean(t.photoId || t.photo);
export async function loadPhoto(t) {
  if (t.photo) return t.photo;
  if (!t.photoId) return null;
  try { return (await getPhoto(t.photoId)) || null; } catch (e) { return null; }
}

// Move as fotos embutidas (versões antigas e backups) para o IndexedDB.
// A cópia antiga só sai depois que a nova está gravada.
export async function moveInlinePhotos() {
  const inline = [...new Set(state.tickets.map(t => t.photo).filter(Boolean))];
  let moved = 0;
  for (const photo of inline) {
    const id = await savePhoto(photo);
    if (!id) break;
    state.tickets.forEach(t => { if (t.photo === photo) { t.photoId = id; delete t.photo; } });
    moved++;
    if (!store.save().ok) break;
    photoLinked(id);
  }
  if (moved) renderAll();
}

// Fotos que chegam em um backup vão direto para o IndexedDB, sem passar pelo localStorage (que é pequeno).
export async function adoptPhotos(tickets) {
  for (const photo of new Set(tickets.map(t => t.photo).filter(Boolean))) {
    const id = await savePhoto(photo);
    if (!id) return; // sem IndexedDB: as restantes seguem embutidas
    tickets.forEach(t => { if (t.photo === photo) { t.photoId = id; delete t.photo; } });
  }
}

// Em um backup sem fotos, o cartão só mantém a ligação se a foto existir neste aparelho.
export async function dropMissingPhotos(tickets) {
  if (!tickets.some(t => t.photoId)) return;
  try {
    const here = new Set(await listPhotoIds());
    tickets.forEach(t => { if (t.photoId && !here.has(t.photoId)) delete t.photoId; });
  } catch (e) { /* sem acesso às fotos agora: não desfaz ligações */ }
}

// Apaga fotos que não pertencem mais a nenhum cartão.
export async function cleanPhotos() {
  if (store.recoveryRaw || store.blocked) return; // cartões danificados podem apontar para elas
  try {
    const used = new Set(state.tickets.map(t => t.photoId));
    const orphans = (await listPhotoIds()).filter(id => !used.has(id) && !pendingPhotos.has(id));
    if (orphans.length) await deletePhotos(orphans);
  } catch (e) { /* tenta de novo na próxima abertura */ }
}

export const contestTitle = c => `${c.name}${c.number ? `, concurso ${c.number}` : ''}`;
export const countGames = n => plural(n, 'jogo', 'jogos');
