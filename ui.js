// Peças de tela compartilhadas: avisos, janela modal, campos e foco.
import { dezenaTokens } from './calc.js';

export const $ = id => document.getElementById(id);

export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  const { dataset, attrs, ...rest } = props;
  Object.assign(node, rest);
  Object.assign(node.dataset, dataset || {});
  Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, v));
  node.append(...children);
  return node;
}

export function button(text, className, onClick, focusKey) {
  const b = el('button', { type: 'button', className, textContent: text });
  if (focusKey) b.dataset.focus = focusKey;
  b.addEventListener('click', onClick);
  return b;
}

let toastTimer = null;
export function showToast(msg, ms) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms || Math.max(2500, msg.length * 60));
}

// ---------- Camadas (modal e visor de foto) ----------
// Enquanto uma camada está aberta, o resto do app fica inerte para toque, teclado e leitor de tela.
let layer = null;
export function openLayer(node, focusTarget, onClose) {
  if (layer) closeLayer();
  layer = { node, onClose, opener: document.activeElement };
  node.classList.add('open');
  $('appShell').inert = true;
  focusTarget.focus({ preventScroll: true });
}
export function closeLayer() {
  if (!layer) return;
  const { node, onClose, opener } = layer;
  layer = null;
  node.classList.remove('open');
  $('appShell').inert = false;
  if (onClose) onClose();
  const target = opener && opener.isConnected ? opener : findByFocusKey(opener) || $('main');
  target.focus({ preventScroll: true });
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && layer) closeLayer(); });

export function openModal(title, contentNode) {
  $('modalTitle').textContent = title;
  $('modalBody').replaceChildren(contentNode);
  openLayer($('modalBackdrop'), $('modalTitle'));
}
$('modalCloseBtn').addEventListener('click', closeLayer);
$('modalBackdrop').addEventListener('click', e => { if (e.target.id === 'modalBackdrop') closeLayer(); });

// ---------- Foco preservado quando uma lista é redesenhada ----------
function findByFocusKey(node) {
  const key = node && node.dataset && node.dataset.focus;
  return key ? document.querySelector(`[data-focus="${CSS.escape(key)}"]`) : null;
}
export function keepingFocus(render) {
  const active = document.activeElement;
  render();
  if (active && !active.isConnected) {
    const again = findByFocusKey(active);
    if (again) again.focus({ preventScroll: true });
  }
}

// ---------- Botões de escolha (filtros, grupos) ----------
export function syncChoice(buttons, isActive) {
  buttons.forEach(b => {
    const on = isActive(b);
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

// ---------- Campos ----------
let fieldSeq = 0;
export function field(labelText, input, wrap) {
  input.id = input.id || `campo-${++fieldSeq}`;
  wrap.append(el('label', { className: 'field-label', htmlFor: input.id, textContent: labelText }), input);
  return input;
}

// O teclado numérico do iPhone não tem espaço: o campo separa as dezenas sozinho.
export function formatDezenasField(inp, ev) {
  const v = inp.value;
  const caret = inp.selectionStart == null ? v.length : inp.selectionStart;
  const deleting = Boolean(ev && /^delete/.test(ev.inputType || ''));
  let out = dezenaTokens(v).join(' ');
  if (!deleting && out && /\D$/.test(v)) out += ' ';
  if (out === v) return;
  const digitsBefore = v.slice(0, caret).replace(/\D/g, '').length;
  let pos = out.length;
  if (caret < v.length) {
    pos = 0;
    for (let seen = 0; pos < out.length && seen < digitsBefore; pos++) if (out[pos] !== ' ') seen++;
  }
  inp.value = out;
  inp.setSelectionRange(pos, pos);
}

export function copyText(text, okMsg) {
  const fallback = () => {
    const ta = el('textarea', { value: text });
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { /* ok continua false */ }
    ta.remove();
    showToast(ok ? okMsg : 'Não foi possível copiar automaticamente.');
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast(okMsg), fallback);
  } else fallback();
}

export const formatDate = iso => iso ? iso.split('-').reverse().join('/') : '';
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// Barra "Todos + grupos"; rola para o lado quando há muitos grupos.
export function renderFilterBar(bar, groups, active, onPick) {
  const key = JSON.stringify(groups.map(g => [g.id, g.label]));
  if (bar.dataset.key !== key) {
    bar.dataset.key = key;
    bar.replaceChildren(...[{ id: 'todos', label: 'Todos' }, ...groups].map(g => {
      const b = button(g.label, 'filter-btn', () => onPick(g.id), `${bar.id}:${g.id}`);
      b.dataset.filter = g.id;
      return b;
    }));
  }
  syncChoice([...bar.children], b => b.dataset.filter === active);
}
