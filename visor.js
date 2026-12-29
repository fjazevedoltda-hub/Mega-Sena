// Visor de foto em tela cheia, com pinça, toque duplo, botões e teclado.
import { $, el, openLayer, closeLayer } from './ui.js';

const MAX = 8;
const stage = $('viewerStage');
const img = $('viewerImg');
const view = { s: 1, x: 0, y: 0 };
const pointers = new Map();
let gesture = null;
let lastTap = { t: 0, x: 0, y: 0 };

function apply() {
  const w = img.offsetWidth * view.s;
  const h = img.offsetHeight * view.s;
  const limX = Math.max(0, (w - stage.clientWidth) / 2);
  const limY = Math.max(0, (h - stage.clientHeight) / 2);
  view.x = Math.min(limX, Math.max(-limX, view.x));
  view.y = Math.min(limY, Math.max(-limY, view.y));
  img.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.s})`;
  $('viewerZoomLabel').textContent = `${Math.round(view.s * 100)}%`;
  $('viewerMinus').disabled = view.s <= 1;
  $('viewerPlus').disabled = view.s >= MAX;
}

// Amplia mantendo parado o ponto (cx, cy), medido a partir do centro da área.
function zoomTo(s, cx = 0, cy = 0) {
  const next = Math.min(MAX, Math.max(1, s));
  const k = next / view.s;
  view.x = cx - (cx - view.x) * k;
  view.y = cy - (cy - view.y) * k;
  view.s = next;
  apply();
}

const fromCenter = (x, y) => {
  const r = stage.getBoundingClientRect();
  return [x - r.left - r.width / 2, y - r.top - r.height / 2];
};

function startGesture() {
  const p = [...pointers.values()];
  if (p.length >= 2) {
    const [cx, cy] = fromCenter((p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2);
    gesture = { dist: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1, cx, cy, ...view };
  } else if (p.length === 1) {
    gesture = { px: p[0].x, py: p[0].y, ...view };
  } else gesture = null;
}

stage.addEventListener('pointerdown', e => {
  stage.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  startGesture();
  if (pointers.size === 1) {
    const near = Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30;
    if (near && e.timeStamp - lastTap.t < 320) {
      const [cx, cy] = fromCenter(e.clientX, e.clientY);
      zoomTo(view.s > 1.05 ? 1 : 3, cx, cy);
      startGesture();
      lastTap = { t: 0, x: 0, y: 0 };
    } else lastTap = { t: e.timeStamp, x: e.clientX, y: e.clientY };
  }
});
stage.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId) || !gesture) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const p = [...pointers.values()];
  if (p.length >= 2 && gesture.dist) {
    const [cx, cy] = fromCenter((p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2);
    const s = Math.min(MAX, Math.max(1, gesture.s * Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) / gesture.dist));
    const k = s / gesture.s;
    Object.assign(view, { s, x: cx - (gesture.cx - gesture.x) * k, y: cy - (gesture.cy - gesture.y) * k });
  } else if (gesture.px != null) {
    view.x = gesture.x + p[0].x - gesture.px;
    view.y = gesture.y + p[0].y - gesture.py;
  }
  apply();
});
['pointerup', 'pointercancel'].forEach(type => stage.addEventListener(type, e => {
  pointers.delete(e.pointerId);
  startGesture();
}));
stage.addEventListener('wheel', e => {
  e.preventDefault();
  zoomTo(view.s * (e.deltaY < 0 ? 1.2 : 1 / 1.2), ...fromCenter(e.clientX, e.clientY));
}, { passive: false });

$('viewer').addEventListener('keydown', e => {
  const pan = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
  if (pan && e.target.id !== 'viewerLines') { view.x += pan[0]; view.y += pan[1]; apply(); e.preventDefault(); }
  if (e.key === '+' || e.key === '=') zoomTo(view.s * 1.5);
  if (e.key === '-') zoomTo(view.s / 1.5);
});
$('viewerPlus').addEventListener('click', () => zoomTo(view.s * 1.5));
$('viewerMinus').addEventListener('click', () => zoomTo(view.s / 1.5));
$('viewerClose').addEventListener('click', closeLayer);
img.addEventListener('load', apply);
window.addEventListener('resize', () => { if ($('viewer').classList.contains('open')) apply(); });

// lines: [{ label, numbers, bad }] exibidos embaixo para comparar com o recibo.
export function openViewer(src, title, lines) {
  Object.assign(view, { s: 1, x: 0, y: 0 });
  pointers.clear();
  img.src = src;
  img.alt = `Foto do recibo: ${title}`;
  $('viewerTitle').textContent = title;
  $('viewerLines').replaceChildren(...lines.map(l =>
    el('div', { className: 'viewer-line' + (l.bad ? ' bad' : '') },
      el('span', { textContent: l.label }), el('strong', { textContent: l.numbers }))));
  openLayer($('viewer'), $('viewerClose'), () => { img.removeAttribute('src'); });
  apply();
}
