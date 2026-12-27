const CACHE_NAME = 'gnr-cache-v8mc';

const ASSETS = [
  './',
  './index.html',
  './style.css?v=8mc',
  './audio-dps.js?v=8mc',
  './alarms.js?v=8mc',
  './visulise-gif.js?v=8mc',
  './app.js?v=8mc',
  './manifest.json',
  './sweden.mp3',
  './lullaby.mp3',
  './wethands.mp3'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // Cache each asset individually so one missing file never breaks the entire Service Worker
      return Promise.allSettled(
        ASSETS.map((url) => cache.add(url).catch(() => {}))
      );
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((k) => (k !== CACHE_NAME ? caches.delete(k) : Promise.resolve()))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      return (
        cached ||
        fetch(event.request).catch(() => caches.match('./index.html'))
      );
    })
  );
});
