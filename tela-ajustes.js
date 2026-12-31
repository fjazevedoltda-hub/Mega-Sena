// Aba Ajustes: chave da IA, preferências, manutenção e recuperação de dados.
import { maskApiKey, createDemoTickets, defaultContest, isDemoTicket, dropDemo, DEMO_DRAWN, EMPTY_DRAWN } from './dados.js';
import { $, showToast, plural } from './ui.js';
import { state, store, commit, saveOrWarn, onRender, renderAll, cleanPhotos } from './nucleo.js';
import { testKey } from './ia.js';
import { download } from './arquivos.js';

export function initAjustes() {
  $('btnSaveApiKey').addEventListener('click', () => {
    state.apiKey = $('apiKeyInput').value.trim();
    state.apiModel = $('apiModelSelect').value;
    if (saveOrWarn()) showToast(state.apiKey ? 'Chave salva! Toque em Testar Conexão.' : 'Chave removida.');
    renderAll();
  });
  $('btnTestApiKey').addEventListener('click', testConnection);
  $('btnShowKey').addEventListener('click', e => {
    const show = $('apiKeyInput').type === 'password';
    $('apiKeyInput').type = show ? 'text' : 'password';
    e.currentTarget.textContent = show ? 'Ocultar chave' : 'Mostrar chave';
    e.currentTarget.setAttribute('aria-pressed', String(show));
  });
  $('saveThumbsCheck').addEventListener('change', e => { state.saveThumbs = e.target.checked; saveOrWarn(); });

  // Exemplos
  $('btnResetDemo').addEventListener('click', () => {
    if (commit(dropDemo) === null) return;
    const n = state.tickets.length;
    showToast(n ? `Exemplos removidos. ${plural(n, 'jogo real mantido', 'jogos reais mantidos')}.` : 'Exemplos removidos! Pronto para seus jogos reais.');
  });
  $('btnLoadDemoAgain').addEventListener('click', () => {
    const real = state.tickets.filter(t => !isDemoTicket(t)).length;
    if (real) { alert(`Você tem ${plural(real, 'jogo real cadastrado', 'jogos reais cadastrados')}. Para não misturar nem apagar, os exemplos só podem ser carregados com a lista vazia.`); return; }
    const c = store.contest();
    if (c.drawn.some(Boolean) && c.drawn.join() !== DEMO_DRAWN.join() && !confirm('As dezenas sorteadas deste concurso serão trocadas pelas do exemplo. Continuar?')) return;
    const note = commit(s => {
      s.tickets = createDemoTickets(c.id, s.groups);
      Object.assign(c, { drawn: [...DEMO_DRAWN], prizes: { 6: null, 5: null, 4: null }, source: '', test: false, confirmed: false });
    });
    if (note !== null) showToast('Exemplos carregados!');
  });
  $('btnWipeAll').addEventListener('click', () => {
    if (!confirm('Apagar TODOS os jogos, bolões e concursos deste aparelho? Seus grupos e a chave da IA serão mantidos.')) return;
    if (!confirm('Confirme novamente: esta ação não pode ser desfeita. Faça um backup antes, se precisar.')) return;
    const note = commit(s => {
      s.tickets = [];
      s.contests = [{ ...defaultContest(), drawn: [...EMPTY_DRAWN] }];
      s.activeContestId = s.contests[0].id;
      s.backedUp = { keys: [], pools: '' };
    });
    if (note !== null) { showToast('Todos os jogos foram apagados.'); cleanPhotos(); }
  });

  // Dados danificados
  $('btnDownloadRecovery').addEventListener('click', () =>
    download(new File([maskApiKey(store.recoveryRaw)], 'mega-virada-dados-danificados.json', { type: 'application/json' })));
  $('btnDiscardRecovery').addEventListener('click', () => {
    if (!confirm('Descartar a cópia dos dados danificados? Baixe antes, se ainda não baixou.')) return;
    const { ok } = store.discardRecovery();
    renderAll();
    showToast(ok ? 'Cópia descartada. Os jogos voltam a ser salvos normalmente.' : '⚠️ Cópia descartada, mas ainda não foi possível salvar. Exporte um backup.', 5000);
  });
  onRender(render);
}

function render() {
  const demo = state.tickets.filter(isDemoTicket).length;
  $('demoBanner').classList.toggle('hidden', !demo);
  $('demoText').textContent = `${plural(demo, 'jogo de exemplo', 'jogos de exemplo')}. ${demo < state.tickets.length ? 'Seus jogos reais serão mantidos.' : 'Saem ao salvar seu 1º jogo.'}`;
  $('recoveryCard').classList.toggle('hidden', !store.recoveryRaw);
  if (document.activeElement !== $('apiKeyInput')) $('apiKeyInput').value = state.apiKey;
  $('apiModelSelect').value = state.apiModel;
  $('saveThumbsCheck').checked = state.saveThumbs;
  showStorage();
}

async function showStorage() {
  const out = $('storageUsageText');
  let extra = '';
  try {
    const { usage } = await navigator.storage.estimate();
    extra = ` Espaço usado: ${(usage / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB.`;
  } catch (e) { /* informação opcional */ }
  out.textContent = `${plural(state.tickets.length, 'cartão salvo', 'cartões salvos')} em ${plural(state.contests.length, 'concurso', 'concursos')}.${extra}`;
}

async function testConnection() {
  const key = $('apiKeyInput').value.trim();
  if (!key) { showToast('Cole sua chave da API do Gemini primeiro.'); return; }
  const btn = $('btnTestApiKey');
  btn.disabled = true;
  showToast('Testando conexão...', 60000);
  try {
    const model = await testKey(key, $('apiModelSelect').value);
    Object.assign(state, { apiKey: key, apiModel: model });
    if (!saveOrWarn()) return;
    renderAll();
    showToast(`✅ Conexão aprovada e chave salva (${model}).`);
  } catch (e) {
    showToast('Falha no teste: ' + e.message, 5000);
  } finally {
    btn.disabled = false;
  }
}
