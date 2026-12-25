const CACHE_NAME = 'night-rain-v5-modular';

const ASSETS = [
  './',
  './index.html',
  './style.css',
  './audio-dps.js?v=5mod',
  './alarms.js?v=5mod',
  './visulise-gif.js?v=5mod',
  './app.js?v=5mod',
  './manifest.json'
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

// Network-First strategy so code updates take effect immediately, falling back to cache
self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Ignore non-HTTP/HTTPS requests (e.g. blob:, data:, chrome-extension:)
  if (req.method !== 'GET' || !req.url.startsWith('http')) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((response) => {
        // Cache valid first-party responses dynamically
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return response;
      })
      .catch(() => caches.match(req))
  );
});
