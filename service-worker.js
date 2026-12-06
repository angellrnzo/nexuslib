const CACHE_NAME = 'nexuslib-cache-v269';
const urlsToCache = [
  './index.html',
  './privacy.html',
  './css/app.css',
  './js/core.js',
  './js/i18n.js',
  './js/nexus-helpers.js',
  './js/custom-selects.js',
  './js/steppers.js',
  './js/grid-filters.js',
  './js/modal-ficha.js',
  './js/stats-challenges.js',
  './js/app.js',
  './js/stats.js',
  './js/calendar.js',
  './js/backup.js',
  './js/boot.js',
  './js/tour.js',
  './js/import.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(urlsToCache))
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;
  // Mismo origen (HTML, CSS, JS, iconos): network-first — el documento y los
  // assets deben ser frescos tras un deploy; el cache queda como fallback
  // offline y se refresca solo en cada respuesta exitosa.
  if (sameOrigin) {
    event.respondWith(
      fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }).catch(() => caches.match(request).then(cached =>
        cached || (request.mode === 'navigate' ? caches.match('./index.html') : undefined)
      ))
    );
    return;
  }
  // CDN/APIs externas: nunca cachear — siempre red.
  event.respondWith(fetch(request));
});

// ---- Web Push (notify-users cron) ----
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const title = data.title || 'NexusLib';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: data.icon || './icons/icon-192.png',
      badge: data.badge || './icons/icon-192.png',
      tag: data.tag || 'nexuslib',
      renotify: false,
      data: { url: data.url || './' }
    })
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || './';
  let safeTarget = target;
  try {
    if (new URL(target, self.location.origin).origin !== self.location.origin) safeTarget = './';
  } catch (e) { safeTarget = './'; }
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if ('focus' in c) { c.navigate(safeTarget); return c.focus(); }
      }
      return clients.openWindow(safeTarget);
    })
  );
});