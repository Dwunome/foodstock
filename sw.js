// Network first, so updates show at once; the cache makes the app open offline.
const CACHE = 'foodstock-v1';
const FILES = ['./', 'style.css', 'icon.svg', 'manifest.webmanifest',
  ...['app', 'store', 'dates', 'products', 'scanner', 'xlsx'].map(f => `js/${f}.js`)];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy)));
    }
    return res;
  }).catch(async () => await caches.match(e.request, { ignoreSearch: true }) ?? Response.error()));
});
