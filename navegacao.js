// Troca de abas.
import { renderAll } from './nucleo.js';

const items = () => document.querySelectorAll('.bottom-nav .nav-item');

export function goTo(tab) {
  document.querySelectorAll('.tab-view').forEach(v => v.classList.toggle('active', v.id === `tab-${tab}`));
  items().forEach(b => {
    const on = b.dataset.tab === tab;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  renderAll(); // a aba pode depender de algo alterado em outra (ex.: rateio do bolão)
  window.scrollTo(0, 0);
}

export function initNavegacao() {
  items().forEach(b => b.addEventListener('click', () => goTo(b.dataset.tab)));
}
