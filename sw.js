// Deixa o app abrir sem internet. Com internet, a página é sempre buscada da rede primeiro,
// para que atualizações cheguem ao aparelho.
const CACHE = 'mega-virada-v2';
const FILES = ['./', 'index.html', 'manifest.json', 'apple-touch-icon.png', 'icon-512.png'];
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('mega-virada-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(event) {
  const cached = await caches.match(event.request, { ignoreSearch: true }) || await caches.match('index.html');
  const network = fetch(event.request).then(async res => {
    const isApp = /\/(index\.html)?$/.test(new URL(event.request.url).pathname);
    if (isApp && res.ok && !res.redirected) await (await caches.open(CACHE)).put('index.html', res.clone());
    return res;
  });
  event.waitUntil(network.catch(() => {}));
  if (!cached) return network;
  const timeout = new Promise(resolve => setTimeout(() => resolve(cached), NETWORK_TIMEOUT_MS));
  return Promise.race([network.then(res => res.ok ? res : cached).catch(() => cached), timeout]);
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(networkFirst(event));
  } else {
    event.respondWith(caches.match(event.request, { ignoreSearch: true }).then(hit => hit || fetch(event.request)));
  }
});
