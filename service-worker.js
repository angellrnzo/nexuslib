const CACHE_NAME = 'nexuslib-cache-v113';
const urlsToCache = [
  './index.html',
  './css/app.css',
  './js/core.js',
  './js/app.js',
  './js/boot.js',
  './js/umami.js',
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
    ))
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