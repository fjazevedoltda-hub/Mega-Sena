// Aviso e instalação de novas versões publicadas no GitHub.
import { APP_VERSION } from './dados.js';
import { $, showToast } from './ui.js';
import { hasUnsavedWork } from './tela-cadastrar.js';

const CHECK_EVERY_MS = 15 * 60 * 1000;
let reg = null;
let ready = null;      // worker da versão nova, já baixada e esperando
let applying = false;
let lastCheck = 0;

const askVersion = worker => new Promise(resolve => {
  const ch = new MessageChannel();
  const timer = setTimeout(() => resolve(''), 3000);
  ch.port1.onmessage = e => { clearTimeout(timer); resolve(String(e.data)); };
  worker.postMessage('VERSAO', [ch.port2]);
});

// Retorna true se o worker traz uma versão diferente da que está na tela.
async function onWaiting(worker) {
  const version = await askVersion(worker);
  if (version === APP_VERSION) { worker.postMessage('ATIVAR'); return false; } // a tela aberta já é a nova
  ready = worker;
  $('updateText').textContent = `Nova versão${version ? ` ${version}` : ''} disponível.`;
  $('updateBanner').classList.remove('hidden');
  $('updateStatus').textContent = `Versão ${APP_VERSION} instalada. Versão ${version || 'nova'} pronta para instalar.`;
  $('btnCheckUpdate').textContent = '⬆️ Atualizar agora';
  return true;
}

const settled = worker => new Promise(resolve => {
  const check = () => { if (worker.state !== 'installing') resolve(worker.state); };
  worker.addEventListener('statechange', check);
  check();
});

function apply() {
  if (!ready) return;
  if (hasUnsavedWork() && !confirm('Há jogos em digitação ou revisão que ainda não foram salvos e serão perdidos.\n\nAtualizar mesmo assim?')) return;
  applying = true;
  showToast('Atualizando...', 10000);
  ready.postMessage('ATIVAR');
}

async function check(manual) {
  if (!reg || (!manual && Date.now() - lastCheck < 60000)) return;
  lastCheck = Date.now();
  try {
    await reg.update();
    const worker = reg.installing || reg.waiting;
    const result = worker ? await settled(worker) : '';
    if (!manual) return;
    if (result === 'redundant') showToast('A nova versão ainda está sendo publicada. Tente de novo em alguns minutos.');
    else if (result && await onWaiting(worker)) showToast('Nova versão pronta! Toque em Atualizar agora.');
    else showToast(`Você já está na versão mais recente (${APP_VERSION}).`);
  } catch (e) {
    if (manual) showToast('Não foi possível verificar agora. Confira a internet.');
  }
}

export async function initAtualizacao() {
  $('updateStatus').textContent = `Versão ${APP_VERSION} instalada.`;
  $('btnUpdateNow').addEventListener('click', apply);
  $('btnUpdateLater').addEventListener('click', () => {
    $('updateBanner').classList.add('hidden');
    showToast('Quando quiser, atualize em Ajustes.');
  });
  $('btnCheckUpdate').addEventListener('click', async () => {
    if (ready) { apply(); return; }
    if (!reg) { showToast('Este navegador não permite verificar por aqui. Feche e abra o app.'); return; }
    $('btnCheckUpdate').disabled = true;
    await check(true);
    $('btnCheckUpdate').disabled = false;
  });
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (applying) location.reload(); });
  try {
    reg = await navigator.serviceWorker.register('sw.js');
  } catch (e) { return; }
  if (!reg) return;
  if (reg.waiting) onWaiting(reg.waiting);
  const watch = () => {
    const w = reg.installing;
    if (w) w.addEventListener('statechange', () => {
      if (w.state === 'installed' && reg.active && reg.active !== w) onWaiting(w);
    });
  };
  watch();
  reg.addEventListener('updatefound', watch);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(false); });
  window.addEventListener('online', () => check(false));
  check(false);
  setInterval(() => { if (!document.hidden) check(false); }, CHECK_EVERY_MS);
}
