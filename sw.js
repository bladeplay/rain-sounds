const CACHE_NAME = 'night-rain-v6-unified';

const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js?v=4hr',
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

// Network-First strategy with hard-bypass for external APIs, CDNs, and CORS proxies
self.addEventListener('fetch', (event) => {
  const requestUrl = new URL(event.request.url);

  // 1. Never intercept external domains (AllOrigins, Giphy, Klipy, Unsplash, etc.)
  if (requestUrl.origin !== self.location.origin) {
    return;
  }

  // 2. Never intercept non-GET or non-HTTP requests (e.g., chrome-extension://, blob:, data:)
  if (event.request.method !== 'GET' || !requestUrl.protocol.startsWith('http')) {
    return;
  }

  // 3. Network-First strategy for local app files with safe fallback
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => {
        return caches.match(event.request).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          return new Response('Offline / Not Found', {
            status: 404,
            statusText: 'Not Found'
          });
        });
      })
  );
});
