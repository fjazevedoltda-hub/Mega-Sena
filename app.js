// Ponto de partida: carrega os dados, liga as telas e desenha.
import { STORAGE_KEY } from './dados.js';
import { isTestDraw } from './calc.js';
import { store, state, renderAll, saveOrWarn, syncFromStorage, moveInlinePhotos, cleanPhotos } from './nucleo.js';
import { initNavegacao } from './navegacao.js';
import { initConcursos } from './concursos.js';
import { initGrupos } from './grupos.js';
import { initConferir, search } from './tela-conferir.js';
import { initCadastrar } from './tela-cadastrar.js';
import { initCartoes } from './tela-cartoes.js';
import { initBolao } from './tela-bolao.js';
import { initAjustes } from './tela-ajustes.js';
import { initBackup } from './backup.js';
import { initAtualizacao } from './atualizacao.js';

store.load();
[initNavegacao, initConcursos, initGrupos, initConferir, initCadastrar, initCartoes, initBolao, initAjustes, initBackup]
  .forEach(init => init());
renderAll();
window.appIniciado = true;

// Dezenas de teste digitadas em versões anteriores ainda não tinham essa marca.
const unmarked = state.contests.filter(c => isTestDraw(c) && !c.test);
if (unmarked.length && !store.problem) {
  unmarked.forEach(c => { c.test = true; });
  saveOrWarn();
}

window.addEventListener('storage', e => { if (e.key === STORAGE_KEY) syncFromStorage(false); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncFromStorage(false); });

if (store.problem) setTimeout(() => alert(store.problem), 300);
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
initAtualizacao();
moveInlinePhotos().then(cleanPhotos);
search(false);
