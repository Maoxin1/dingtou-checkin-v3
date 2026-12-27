const CACHE = 'dingtou-v3-shell-11';
const ASSETS = ['./index.html', './style.css', './state.js', './app.js',
  './manifest.webmanifest', './icon-192.png', './icon-512.png', './sync-data.js', './sync-client.js'];
const SHELL = new URL('./index.html', self.registration.scope).href;
const assetURLs = new Set(ASSETS.map(asset => new URL(asset, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('dingtou-v3-shell-') && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const navigation = request.mode === 'navigate' &&
    (request.url.split(/[?#]/)[0] === self.registration.scope || request.url.split(/[?#]/)[0] === SHELL);
  if (!navigation && !assetURLs.has(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Serve one consistent, precached app version until the next worker activates.
    return (await cache.match(navigation ? SHELL : request)) ?? fetch(request);
  })());
});
