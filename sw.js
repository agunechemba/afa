'use strict';

// Change the version number whenever any file changes.
const CACHE = 'ifa-v6';
const FILES = [
  './', 'styles.css', 'app.js', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png', 'icon-512.png', 'maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names
        .filter((name) => /^(afa|ifa)-/.test(name) && name !== CACHE)
        .map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Both "folder/" and "folder/index.html" open the cached app page.
  const home = new URL('./', self.location).pathname;
  const isHome = request.mode === 'navigate' &&
    (url.pathname === home || url.pathname === home + 'index.html');

  event.respondWith(
    caches.open(CACHE)
      .then((cache) => cache.match(isHome ? './' : request, { ignoreSearch: true }))
      .then((cached) => cached || fetch(request))
  );
});
