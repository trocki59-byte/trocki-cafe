// Only installation assets are cached. Never cache API, auth, orders or payments.
const scope = self.registration.scope;
const prefix = 'trocki-cafe-pwa:' + new URL(scope).pathname + ':';
const cacheName = prefix + '84cd847ecb7bc606';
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

// Privacy-safe background reminders, separate from installation asset caching.
const pickupPushKey = /^[a-f0-9]{64}$/;
const pickupPushTag = /^[a-f0-9-]{36}$/;
self.addEventListener('push', event => {
  let payload;
  try { payload = event.data?.json(); } catch { return; }
  if (payload?.kind !== 'pickup-ready' || !pickupPushKey.test(payload.shop) || !pickupPushTag.test(payload.tag)) return;
  event.waitUntil(self.registration.showNotification('Siparişiniz hazır', {
    body: 'Siparişinizi teslim alabilirsiniz.',
    tag: 'pickup-ready-' + payload.tag,
    icon: new URL('icons/icon-192.png', scope).href,
    data: {shop: payload.shop}
  }));
});
self.addEventListener('notificationclick', event => {
  const {tag, data} = event.notification;
  if (!tag?.startsWith('pickup-ready-') || !pickupPushKey.test(data?.shop || '')) return;
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL('isletme/musteri/', scope);
    url.searchParams.set('kafe', data.shop);
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    const open = windows.find(client => client.url === url.href);
    if (open) return open.focus();
    return self.clients.openWindow(url.href);
  })());
});
