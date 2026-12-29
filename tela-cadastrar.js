// Aba Novo jogo: leitura por foto com revisão obrigatória e digitação manual.
import { MIN_DEZENAS, MAX_DEZENAS, PRECO_JOGO_CENTAVOS, comb, formatMoney, pad2, parseNumberString, validateNumbers, describeNumbers } from './calc.js';
import { newId, dropDemo } from './dados.js';
import { $, el, button, showToast, syncChoice, formatDezenasField } from './ui.js';
import { state, store, commit, saveOrWarn, confirmUnusual, onRender, onContestChange, savePhoto, photoLinked } from './nucleo.js';
import { readReceipt } from './ia.js';
import { openViewer } from './visor.js';
import { openGroupForm } from './grupos.js';
import { goTo } from './navegacao.js';

let manualSelected = []; // pode conter valores inválidos: eles são mostrados, nunca descartados
let scan = null;
let review = { photo: null, thumb: null, contest: '', games: [] };

export function initCadastrar() {
  // Manual
  const grid = $('manualNumGrid');
  for (let n = 1; n <= 60; n++) {
    const b = button(pad2(n), 'slip-cell', () => toggleNum(n));
    b.dataset.num = String(n);
    grid.append(b);
  }
  $('manualQuickInput').addEventListener('input', e => {
    formatDezenasField(e.target, e);
    manualSelected = parseNumberString(e.target.value);
    refreshManual();
  });
  $('btnClearManual').addEventListener('click', clearManual);
  $('btnSaveManual').addEventListener('click', saveManual);
  refreshManual();

  // Modo
  const modes = [$('modePhotoBtn'), $('modeManualBtn')];
  const setMode = btn => {
    syncChoice(modes, b => b === btn);
    $('photoModeArea').classList.toggle('hidden', btn !== modes[0]);
    $('manualModeArea').classList.toggle('hidden', btn !== modes[1]);
  };
  modes.forEach(b => b.addEventListener('click', () => setMode(b)));
  setMode(modes[0]);

  // Foto
  $('btnGoAjustes').addEventListener('click', () => { goTo('ajustes'); $('keyHelp').open = true; $('keyHelpTitle').focus(); });
  $('btnTakePhoto').addEventListener('click', () => $('cameraInput').click());
  $('btnPickGallery').addEventListener('click', () => $('galleryInput').click());
  ['cameraInput', 'galleryInput'].forEach(id => $(id).addEventListener('change', e => {
    const file = e.target.files[0];
    e.target.value = '';
    handlePhoto(file);
  }));
  $('btnCancelScan').addEventListener('click', () => {
    if (!scan) return;
    scan.cancelled = true;
    scan.controller.abort();
    scan = null;
    setScanning(false);
    showToast('Leitura cancelada.');
  });

  // Revisão
  $('reviewPhotoBtn').addEventListener('click', zoomReview);
  $('btnCancelReview').addEventListener('click', closeReview);
  $('btnAddReviewGame').addEventListener('click', () => {
    review.games.push({ label: '', auto: true, raw: '' });
    relabel();
    renderReview();
  });
  $('btnConfirmReview').addEventListener('click', confirmReview);

  onRender(render);
  onContestChange(() => { relabel(); renderReview(); });
}

function render() {
  const c = store.contest();
  $('addIntro').textContent = `Registre aqui os jogos que você já apostou. Eles ficam no ${c.number ? `concurso ${c.number}` : 'concurso aberto'}, e a aba Conferir mostra os acertos depois do sorteio.`;
  $('groupLockGrid').replaceChildren(...state.groups.map(g => {
    const on = g.id === state.activeGroupLock;
    const b = button('', `group-lock-btn${on ? ` active cor-${g.color}` : ''}`, () => {
      state.activeGroupLock = g.id;
      saveOrWarn();
      relabel();
      renderReview();
      render();
      document.querySelector(`[data-focus="trava:${CSS.escape(g.id)}"]`).focus();
    }, `trava:${g.id}`);
    b.dataset.group = g.id;
    b.setAttribute('aria-pressed', String(on));
    b.append(el('span', { textContent: g.emoji, attrs: { 'aria-hidden': 'true' } }), el('span', { textContent: g.label }));
    return b;
  }), button('+ Novo grupo', 'group-lock-btn new', () => openGroupForm(null, g => {
    state.activeGroupLock = g.id;
    saveOrWarn();
    relabel();
    renderReview();
    render();
  }), 'trava:novo'));
  $('btnConfirmReview').textContent = `✅ Confirmar e Salvar em ${store.group(state.activeGroupLock).label}`;
  $('slipTitle').textContent = [store.group(state.activeGroupLock).label, c.number && `Concurso ${c.number}`].filter(Boolean).join(' · ');
  $('apiWarningBox').classList.toggle('hidden', Boolean(state.apiKey.trim()));
}

// ---------- Manual ----------
function toggleNum(n) {
  if (manualSelected.includes(n)) manualSelected = manualSelected.filter(x => x !== n);
  else if (manualSelected.length >= MAX_DEZENAS) { showToast(`Máximo de ${MAX_DEZENAS} dezenas por jogo.`); return; }
  else manualSelected = [...manualSelected, n].sort((a, b) => a - b);
  $('manualQuickInput').value = manualSelected.map(pad2).join(' ');
  refreshManual();
}

function refreshManual() {
  const n = manualSelected.length;
  document.querySelectorAll('#manualNumGrid .slip-cell').forEach(c => {
    const on = manualSelected.includes(Number(c.dataset.num));
    c.classList.toggle('selected', on);
    c.setAttribute('aria-pressed', String(on));
  });
  $('manualCountBadge').textContent = `${n} marcado${n === 1 ? '' : 's'}`;
  const check = validateNumbers(manualSelected);
  const missing = MIN_DEZENAS - n;
  const onlyMissing = missing > 0 && manualSelected.every((x, i) => x >= 1 && x <= 60 && manualSelected.indexOf(x) === i);
  const status = $('manualStatus');
  status.className = `slip-foot ${check.valid ? 'ok' : onlyMissing ? '' : 'err'}`;
  status.textContent = check.valid
    ? `✓ ${describeNumbers(n)} · ${formatMoney(comb(n, 6) * PRECO_JOGO_CENTAVOS)}`
    : !n ? `Marque de ${MIN_DEZENAS} a ${MAX_DEZENAS} números`
      : onlyMissing ? `Falta${missing > 1 ? 'm' : ''} ${missing} número${missing > 1 ? 's' : ''} para completar o jogo`
        : `⚠️ ${check.reason}`;
}

function clearManual() {
  manualSelected = [];
  $('manualLabelInput').value = '';
  $('manualQuickInput').value = '';
  refreshManual();
}

function saveManual() {
  const check = validateNumbers(manualSelected);
  if (!check.valid) { showToast(check.reason); return; }
  const group = state.activeGroupLock;
  const label = $('manualLabelInput').value.trim() || store.nextLabel(group);
  if (!confirmUnusual([{ label, numbers: check.sorted }])) return;
  const contestId = store.contest().id;
  const note = commit(s => {
    dropDemo(s);
    s.tickets.unshift({ id: newId('t'), label, group, numbers: check.sorted, createdAt: Date.now(), contestId });
  });
  if (note === null) return; // não gravou: mantém o que foi digitado
  clearManual();
  showToast(`Cartão "${label}" salvo em ${store.group(group).label}!${note}`);
}

// ---------- Foto ----------
function setScanning(on) {
  $('aiLoadingBox').classList.toggle('hidden', !on);
  $('btnTakePhoto').disabled = on;
  $('btnPickGallery').disabled = on;
}

function readImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, free: () => URL.revokeObjectURL(url) });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('imagem inválida.')); };
    img.src = url;
  });
}
function toJpeg(img, maxDim, quality) {
  const k = Math.min(1, maxDim / Math.max(img.width, img.height));
  const canvas = el('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

async function handlePhoto(file) {
  if (!file || scan) return;
  if (review.games.some(g => g.raw.trim()) &&
      !confirm('Há jogos em revisão ainda não salvos. Descartar e ler a nova foto?')) return;
  closeReview();
  const mine = scan = { controller: new AbortController(), cancelled: false };
  setScanning(true);
  try {
    const { img, free } = await readImage(file);
    const photo = toJpeg(img, 2048, 0.85);
    const thumb = toJpeg(img, 1600, 0.75);
    free();

    let games = [];
    let contest = '';
    let note = 'Chave API não configurada — digite os números olhando a foto acima ou crie a chave em Ajustes.';
    if (state.apiKey.trim()) {
      try {
        const res = await readReceipt(state.apiKey.trim(), state.apiModel, photo, mine.controller);
        ({ games, contest } = res);
        if (res.model !== state.apiModel) { state.apiModel = res.model; saveOrWarn(); }
        const bad = games.filter(g => !validateNumbers(g).valid).length;
        note = games.length
          ? `IA detectou ${games.length} jogo(s). Amplie a foto e confira cada número antes de salvar.${bad ? ` ${bad} em vermelho precisa(m) de correção.` : ''}`
          : 'A IA não encontrou jogos claros nesta foto. Digite as dezenas abaixo olhando a foto.';
      } catch (e) {
        note = `Não foi possível ler automaticamente: ${e.message} Você pode digitar as dezenas olhando a foto acima.`;
      }
    }
    if (mine.cancelled) return;
    review = {
      photo, thumb, contest,
      games: (games.length ? games : [[]]).map(nums => ({ label: '', auto: true, raw: nums.map(pad2).join(' ') }))
    };
    relabel();
    $('reviewPhotoImg').src = photo;
    $('reviewAiNote').textContent = note;
    renderReview();
    $('reviewContainer').classList.remove('hidden');
    $('reviewTitle').focus({ preventScroll: true });
  } catch (e) {
    if (!mine.cancelled) showToast('Erro ao processar a foto: ' + e.message);
  } finally {
    if (scan === mine) { scan = null; setScanning(false); }
  }
}

// ---------- Revisão ----------
export const hasUnsavedWork = () => Boolean(scan) || review.games.some(g => g.raw.trim()) || manualSelected.length > 0;

function closeReview() {
  review = { photo: null, thumb: null, contest: '', games: [] };
  $('reviewContainer').classList.add('hidden');
  $('reviewPhotoImg').removeAttribute('src');
}

// Renomeia os jogos que ainda têm nome automático (grupo ou concurso pode ter mudado).
function relabel() {
  const used = review.games.filter(g => !g.auto).map(g => g.label);
  review.games.forEach(g => {
    if (!g.auto) return;
    g.label = store.nextLabel(state.activeGroupLock, used);
    used.push(g.label);
  });
}

function zoomReview() {
  if (!review.photo) return;
  openViewer(review.photo, 'Compare com o recibo', review.games.map(g => ({
    label: g.label, numbers: g.raw || '(vazio)', bad: !validateNumbers(parseNumberString(g.raw)).valid
  })));
}

const contestMismatch = () => {
  const c = store.contest();
  return review.contest && c.number && review.contest !== c.number;
};

function renderReview() {
  const warn = $('reviewContestWarn');
  warn.classList.toggle('hidden', !contestMismatch());
  warn.textContent = contestMismatch()
    ? `⚠️ O recibo parece ser do concurso ${review.contest}, mas está aberto o ${store.contest().number}. Se for o caso, troque o concurso no topo.` : '';

  $('reviewGamesList').replaceChildren(...review.games.map((g, idx) => {
    const box = el('div');
    const name = el('input', { type: 'text', className: 'text-input slim', value: g.label, maxLength: 80, placeholder: 'Nome do bilhete', attrs: { 'aria-label': `Nome do jogo ${idx + 1}` } });
    name.addEventListener('input', () => { g.label = name.value; g.auto = false; });
    const top = el('div', { className: 'review-top' }, name);
    if (review.games.length > 1) {
      const del = button('Remover', 'action-chip danger', () => { review.games.splice(idx, 1); relabel(); renderReview(); });
      del.setAttribute('aria-label', `Remover jogo ${idx + 1}`);
      top.append(del);
    }
    const status = el('div', { id: `reviewStatus${idx}` });
    const nums = el('input', { type: 'text', inputMode: 'numeric', className: 'text-input nums', value: g.raw, placeholder: 'Ex: 05 14 23 38 47 56', autocomplete: 'off',
      attrs: { 'aria-label': `Dezenas do jogo ${idx + 1}`, 'aria-describedby': status.id } });
    const refresh = () => {
      const c = validateNumbers(parseNumberString(g.raw));
      box.className = `review-game-box ${c.valid ? 'valid' : 'invalid'}`;
      status.className = `review-status ${c.valid ? 'ok' : 'err'}`;
      status.textContent = c.valid ? `✓ Jogo válido (${describeNumbers(c.sorted.length)}): ${c.sorted.map(pad2).join(' - ')}` : `⚠️ ${c.reason}`;
    };
    nums.addEventListener('input', e => { formatDezenasField(nums, e); g.raw = nums.value; refresh(); });
    refresh();
    box.append(top, nums, status);
    return box;
  }));
}

async function confirmReview() {
  if (!review.games.length) { showToast('Adicione pelo menos um jogo para salvar.'); return; }
  const group = state.activeGroupLock;
  const contestId = store.contest().id;
  const items = [];
  for (const [i, g] of review.games.entries()) {
    const check = validateNumbers(parseNumberString(g.raw));
    if (!check.valid) { showToast(`Corrija o jogo "${g.label || i + 1}": ${check.reason}`); return; }
    items.push({ label: g.label.trim() || store.nextLabel(group, items.map(x => x.label)), numbers: check.sorted });
  }
  if (contestMismatch() && !confirm(`O recibo parece ser do concurso ${review.contest}, mas você vai salvar no ${store.contest().number}.\n\nSalvar assim mesmo?`)) return;
  if (!confirmUnusual(items)) return;

  const btn = $('btnConfirmReview');
  btn.disabled = true; // evita salvar duas vezes enquanto a foto é gravada
  try {
    const wantPhoto = state.saveThumbs && review.thumb;
    const photoId = wantPhoto ? await savePhoto(review.thumb) : null;
    const now = Date.now();
    const note = commit(s => {
      dropDemo(s);
      s.tickets.unshift(...items.map((it, i) => ({
        id: newId('t'), ...it, group, contestId, createdAt: now + items.length - i, ...(photoId ? { photoId } : {})
      })));
    });
    if (photoId) photoLinked(photoId);
    if (note === null) return; // não gravou: a revisão continua aberta
    closeReview();
    showToast(`${items.length} jogo(s) salvo(s) em ${store.group(group).label}!${note}${wantPhoto && !photoId ? ' A foto não pôde ser guardada.' : ''}`);
  } finally {
    btn.disabled = false;
  }
}
