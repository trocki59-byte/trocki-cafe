// Only installation assets are cached. Never cache API, auth, orders or payments.
const scope = self.registration.scope;
const prefix = 'trocki-cafe-pwa:' + new URL(scope).pathname + ':';
const cacheName = prefix + '841c30141ee8679e';
const files = ['offline.html', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'].map(path => new URL(path, scope).href);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files.map(url => new Request(url, {cache: 'reload'})))));
  // No skipWaiting: do not reload or replace an open payment session.
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== new URL(scope).origin || !url.href.startsWith(scope)) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request, {cache: 'no-cache'}).catch(() => caches.match(new URL('offline.html', scope).href).then(response => response || new Response('İnternet bağlantısı gerekiyor.', {status: 503, headers: {'Content-Type':'text/plain; charset=utf-8'}}))));
  } else if (files.includes(url.href)) {
    event.respondWith(caches.match(request).then(response => response || fetch(request)));
  }
});
