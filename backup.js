// Lembrete, exportação e importação de backup.
import { pad2 } from './calc.js';
import { buildBackup, parseBackup, freshTickets, mergeBackup, replaceWithBackup, markBackedUp, pendingBackup, isDemoTicket } from './dados.js';
import { $, el, button, openModal, closeLayer, showToast, plural } from './ui.js';
import { state, commit, saveOrWarn, onRender, renderAll, hasPhoto, loadPhoto, moveInlinePhotos, cleanPhotos } from './nucleo.js';

let snoozedAt = -1; // quantidade pendente quando o usuário tocou em "Depois"

export function initBackup() {
  $('btnBackupNow').addEventListener('click', startExport);
  $('btnExportBackup').addEventListener('click', startExport);
  $('btnBackupLater').addEventListener('click', () => { snoozedAt = pendingBackup(state).tickets; render(); });
  $('btnImportBackup').addEventListener('click', () => $('importFileInput').click());
  $('importFileInput').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      openImport(parseBackup(await file.text()));
    } catch (err) {
      showToast('Erro ao importar: ' + err.message, 5000);
    }
  });
  onRender(render);
}

function render() {
  const p = pendingBackup(state);
  const need = p.tickets > 0 || p.pools;
  $('backupBanner').classList.toggle('hidden', !need || (snoozedAt >= 0 && p.tickets <= snoozedAt));
  const what = p.tickets ? plural(p.tickets, 'jogo sem backup', 'jogos sem backup') : 'Bolão alterado sem backup';
  $('backupText').textContent = `${what}. Os dados ficam só neste aparelho.`;
  $('backupStatus').textContent = need ? `⚠️ ${what}.` : state.tickets.some(t => !isDemoTicket(t)) ? '✓ Backup em dia.' : '';
  $('backupStatus').className = need ? 'txt-warn' : 'txt-ok';
}

function startExport() {
  if (!state.tickets.some(t => !isDemoTicket(t))) { showToast('Nenhum jogo real para exportar ainda.'); return; }
  if (!state.tickets.some(hasPhoto)) { exportFile(false); return; }
  const wrap = el('div');
  wrap.append(
    el('p', { className: 'muted-note', textContent: 'O backup leve guarda jogos, concursos, grupos e bolões. O completo inclui as fotos dos recibos e pode ficar grande.' }),
    button('Backup leve (sem fotos)', 'btn btn-primary', () => { closeLayer(); exportFile(false); }),
    button('Backup completo (com fotos)', 'btn btn-secondary', () => { closeLayer(); exportFile(true); }));
  openModal('Exportar backup', wrap);
}

async function exportFile(withPhotos) {
  const data = buildBackup(state);
  let missing = 0;
  for (const t of data.tickets) {
    if (withPhotos && hasPhoto(t)) {
      const photo = await loadPhoto(t);
      if (photo) t.photo = photo; else missing++;
    } else delete t.photo;
  }
  // Fotos iguais (vários jogos do mesmo recibo) entram uma única vez no arquivo.
  if (withPhotos) {
    data.photos = [...new Set(data.tickets.map(t => t.photo).filter(Boolean))];
    data.tickets.forEach(t => { if (t.photo) { t.photoRef = data.photos.indexOf(t.photo); delete t.photo; } });
  }
  const d = new Date();
  const name = `mega-virada-backup-${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}.json`;
  const done = () => {
    markBackedUp(state);
    snoozedAt = -1;
    saveOrWarn();
    renderAll();
    showToast(`Backup exportado!${missing ? ` ${missing} foto(s) não encontrada(s).` : ''}`);
  };
  await deliver(new File([JSON.stringify(data)], name, { type: 'application/json' }), done);
}

// Folha de compartilhamento no celular; download nos demais.
async function deliver(file, done) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      done();
      return;
    } catch (e) {
      if (e.name === 'AbortError') { showToast('Backup cancelado.'); return; }
      if (e.name === 'NotAllowedError') { // preparar o arquivo demorou: o iOS exige um novo toque
        const wrap = el('div');
        wrap.append(button('Salvar arquivo', 'btn btn-primary', () => { closeLayer(); deliver(file, done); }));
        openModal('Backup pronto', wrap);
        return;
      }
    }
  }
  download(file);
  done();
}

export function download(file) {
  const url = URL.createObjectURL(file);
  const a = el('a', { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function openImport(backup) {
  const mine = state.tickets.filter(t => !isDemoTicket(t)).length;
  const total = backup.tickets.length;
  const fresh = freshTickets(state, backup).length;
  const wrap = el('div');
  wrap.append(el('p', { className: 'muted-note', textContent:
    `O backup tem ${plural(total, 'jogo', 'jogos')}; ${fresh} ainda não está(ão) neste aparelho, que tem ${mine}.` +
    (backup.lost ? ` ⚠️ ${backup.lost} registro(s) inválido(s) serão ignorados.` : '') }));

  const finish = async (note, msg) => {
    closeLayer();
    if (note === null) return;
    showToast(msg + note);
    await moveInlinePhotos();
    cleanPhotos();
  };
  const merge = button(`Juntar (adicionar ${fresh})`, 'btn btn-primary', () =>
    finish(commit(s => mergeBackup(s, backup)), `${plural(fresh, 'jogo adicionado', 'jogos adicionados')}!`));
  merge.disabled = fresh === 0 && !backup.contests.some(c => Object.values(c.pools).some(p => p.people.length));
  wrap.append(merge,
    button(`Substituir tudo pelo backup (${total})`, 'btn btn-danger', () => {
      if (mine && !confirm(`Isso apaga os ${mine} jogo(s), grupos e bolões deste aparelho e deixa só o que está no backup. Continuar?`)) return;
      finish(commit(s => { replaceWithBackup(s, backup); markBackedUp(s); }), `Backup restaurado (${plural(total, 'jogo', 'jogos')})!`);
    }),
    button('Cancelar', 'btn btn-secondary', closeLayer));
  openModal('Importar backup', wrap);
}
