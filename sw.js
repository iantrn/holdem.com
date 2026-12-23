/* global self, caches, fetch, Request, URL */
const CACHE = 'holdem-solo-2bc42b0c98f2';
const FILES = ["./","./assets/AdvicePanel-BNmVRvEN.js","./assets/AdvicePanel-jJ-8dlCK.css","./assets/Analyze-DLivZVUq.css","./assets/Analyze-Di0iBHJM.js","./assets/Card-DkNRZ1e0.js","./assets/CardField-DbX8BMNp.css","./assets/CardField-DifJ6ifd.js","./assets/ConfirmButton-D53dDJJd.js","./assets/Exercises-D8zQFpeO.js","./assets/Home-D4HeHCAv.js","./assets/Learn-WZbxH6ZX.css","./assets/Learn-jM4IiIg8.js","./assets/Library-6R6Yp_z8.js","./assets/Library-BJmRWhDJ.css","./assets/Play-6LRUVDzA.js","./assets/Play-DxC8V20S.css","./assets/PokerTable-Dsjxb6uY.js","./assets/RangeGrid-BupS-UyT.css","./assets/RangeGrid-GiftCwPq.js","./assets/Rate-Bb1h1KKz.css","./assets/Rate-Cb-xZ5Ds.js","./assets/Settings-DqinfkGQ.js","./assets/Stats-DcENY1VH.js","./assets/Study-BztO0OKM.js","./assets/Study-Dp-2p1B1.css","./assets/TagsField-B-5oNAI9.js","./assets/atkinson-hyperlegible-next-latin-ext-wght-normal-C6vrW8VD.woff2","./assets/atkinson-hyperlegible-next-latin-wght-normal-BcXVPD7q.woff2","./assets/backup-Dq8Ynpnq.js","./assets/bank-Cd67spHz.js","./assets/bricolage-grotesque-latin-ext-wght-normal-BzvOKk0a.woff2","./assets/bricolage-grotesque-latin-wght-normal-CSj8YlpE.woff2","./assets/bricolage-grotesque-vietnamese-wght-normal-CP_kUC2S.woff2","./assets/compute--sQ2vXMI.js","./assets/compute.worker-CNSgnpAA.js","./assets/download-Bz4eHsKu.js","./assets/index-Cz23yRdI.css","./assets/index-DT64cTU5.js","./assets/labels-C_lsZ1i6.js","./assets/lessons-Cop5xoRx.js","./assets/paths-acgDKK5g.js","./assets/record-CaF-sGIA.js","./assets/scenarios-90PnAsha.js","./assets/solver-CLsqrD-E.wasm","./assets/solver.worker-BEB3bTV0.js","./assets/stats-DzgNiKkr.js","./assets/text-CK8FFs88.js","./assets/titles-B7pFcO8x.js","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest"];

// Pas de skipWaiting : un onglet ouvert garde les fichiers de sa version jusqu'à sa fermeture.
self.addEventListener('install', (event) => {
  // `reload` : sans lui, le cache HTTP pourrait fournir l'ancienne page avec les nouveaux fichiers.
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' })))),
  );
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
      fetch(request, { cache: 'no-cache' }).catch(() => caches.match('./', { ignoreVary: true })),
    );
    return;
  }
  // Un serveur peut répondre « Vary: Origin » : sans ignoreVary, le module JavaScript gardé en cache
  // n'est pas reconnu et l'application ne s'ouvre pas hors ligne.
  event.respondWith(
    caches.match(request, { ignoreVary: true }).then((hit) => hit ?? fetch(request)),
  );
});
