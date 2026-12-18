/* Minimal A-Z Talkie service worker — PWA installability only, no fetch proxy. */
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  /* network default — do not proxy */
});
