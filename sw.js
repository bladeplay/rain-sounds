const CACHE_NAME = 'night-rain-v6-fixed';

const CACHE_NAME = 'gnr-cache-v7mc';

const ASSETS = [
  './',
  './index.html',
  './style.css?v=7mc',
  './audio-dps.js?v=7mc',
  './alarms.js?v=7mc',
  './visuals-gif.js?v=7mc',
  './app.js?v=7mc',
  './manifest.json',

  // 🎹 C418 Original Studio Audio Files (Offline & Lock-Screen Playback)
  './sweden.mp3',
  './lullaby.mp3',
  './wethands.mp3'
];


self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Network-First strategy so code updates always take effect immediately
self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Ignore non-HTTP/HTTPS requests (e.g., procedural WAV blob: or data: URLs)
  if (req.method !== 'GET' || !req.url.startsWith('http')) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return response;
      })
      .catch(() => caches.match(req))
  );
});
