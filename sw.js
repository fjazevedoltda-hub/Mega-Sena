// Guarda o app inteiro no aparelho (abre sem internet) e prepara as atualizações.
// A cada publicação, mude VERSION aqui e APP_VERSION em dados.js para o mesmo número:
// é isso que faz o aviso "Nova versão disponível" aparecer.
const VERSION = '3.9.1';
const CACHE = `mega-virada-${VERSION}`;
const FILES = [
  'index.html', 'styles.css', 'manifest.json', 'apple-touch-icon.png', 'icon-512.png',
  'partida.js', 'app.js', 'nucleo.js', 'dados.js', 'calc.js', 'fotos.js', 'ia.js', 'resultado.js',
  'ui.js', 'visor.js', 'navegacao.js', 'concursos.js', 'grupos.js', 'backup.js', 'arquivos.js', 'pdf.js', 'relatorio.js', 'atualizacao.js',
  'tela-conferir.js', 'tela-cadastrar.js', 'tela-cartoes.js', 'tela-bolao.js', 'tela-ajustes.js'
];
const inScope = f => new URL(f, self.registration.scope).href;

// Baixa tudo ou nada: nunca mistura arquivos de versões diferentes.
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(inScope(f), { cache: 'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('mega-virada-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (event.data === 'VERSAO') event.ports[0].postMessage(VERSION);
  if (event.data === 'ATIVAR') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const clean = url.origin + url.pathname;
  const target = clean === self.registration.scope ? inScope('index.html') : clean;
  if (!FILES.some(f => inScope(f) === target)) return;
  event.respondWith(
    caches.open(CACHE).then(c => c.match(target)).then(hit => hit || fetch(event.request))
  );
});
