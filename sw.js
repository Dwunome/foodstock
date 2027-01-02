// Network first, so updates show at once; the cache makes the app open offline.
// GitHub Pages lets the browser keep files for ten minutes, so always ask whether they have changed.
const CACHE = 'foodstock-v15';
const FILES = ['./', 'style.css', 'icon.svg', 'manifest.webmanifest',
  ...['app', 'store', 'dates', 'products', 'scanner', 'date-scanner', 'focus', 'camera', 'parse-date', 'read-date', 'text-lines', 'line-reader', 'line-model', 'sync', 'notify', 'xlsx'].map(f => `js/${f}.js`)];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // The text recognition files are large and never change.
  const cached = e.request.url.includes('/vendor/') ? caches.match(e.request) : Promise.resolve();
  e.respondWith(cached.then(hit => hit ?? fetch(e.request, { cache: 'no-cache' }).then(res => {
    if (res.ok) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy)));
    }
    return res;
  }).catch(async () => await caches.match(e.request, { ignoreSearch: true }) ?? Response.error())));
});
