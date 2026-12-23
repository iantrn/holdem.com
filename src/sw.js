/* global self, caches, fetch, URL */
const CACHE = 'holdem-solo-__VERSION__';
const FILES = ['__FILES__'];

// Pas de skipWaiting : un onglet ouvert garde les fichiers de sa version jusqu'à sa fermeture.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('holdem-solo-') && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Réseau d'abord pour la page : une nouvelle version est prise dès qu'elle est disponible.
    event.respondWith(
      fetch(request).catch(() => caches.match('./index.html', { ignoreVary: true })),
    );
    return;
  }
  // Un serveur peut répondre « Vary: Origin » : sans ignoreVary, le module JavaScript gardé en cache
  // n'est pas reconnu et l'application ne s'ouvre pas hors ligne.
  event.respondWith(
    caches.match(request, { ignoreVary: true }).then((hit) => hit ?? fetch(request)),
  );
});
