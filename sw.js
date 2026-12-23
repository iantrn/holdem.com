/* global self, caches, fetch, Request, URL */
const CACHE = 'holdem-solo-2890ff2a17cc';
const FILES = ["./","./assets/AdvicePanel-CVIvV-Of.css","./assets/AdvicePanel-DmTU4HZb.js","./assets/Analyze-BpsvS8Z2.css","./assets/Analyze-DIFYtvG2.js","./assets/CardField-BnOB6RPz.css","./assets/CardField-CmHunkyU.js","./assets/ConfirmButton-ClIfYSvD.js","./assets/Exercises-Dsiuklmm.js","./assets/Home-CTqdyTFF.js","./assets/Learn-BifUq3l4.css","./assets/Learn-ZXLBB4YI.js","./assets/Library-CztRB-In.js","./assets/Library-DtNUpR_4.css","./assets/Play-5wCnGAGE.css","./assets/Play-BLzqAxmA.js","./assets/PokerTable-BrnLNiUY.js","./assets/RangeGrid-0AQqSB4D.css","./assets/RangeGrid-4z4hRtFI.js","./assets/Rate-DI4ikYZ2.js","./assets/Rate-DMWMvEZO.css","./assets/Settings-Bu3EnlKN.js","./assets/Stats-BRvBnlv4.js","./assets/Study-BKo4yfZm.js","./assets/Study-BXkO0uK7.css","./assets/TagsField-CPjTPQML.js","./assets/Verdict-Ck1_xYyT.js","./assets/backup-CWTPFvgD.js","./assets/bank-DlugP_-j.js","./assets/bricolage-grotesque-latin-ext-wght-normal-BzvOKk0a.woff2","./assets/bricolage-grotesque-latin-wght-normal-CSj8YlpE.woff2","./assets/bricolage-grotesque-vietnamese-wght-normal-CP_kUC2S.woff2","./assets/clock-Kq7MS_3Y.js","./assets/compute--sQ2vXMI.js","./assets/compute.worker-CNSgnpAA.js","./assets/download-Bz4eHsKu.js","./assets/index-CKrVcvOd.js","./assets/index-D9PTR_Lh.css","./assets/instrument-sans-latin-ext-wght-normal-B5bTHO_g.woff2","./assets/instrument-sans-latin-wght-normal-BbzFLZTg.woff2","./assets/lessons-Cop5xoRx.js","./assets/paths-Dcx4Ie92.js","./assets/record-8hqdc935.js","./assets/scenarios-90PnAsha.js","./assets/solver-CLsqrD-E.wasm","./assets/solver.worker-BEB3bTV0.js","./assets/stats-6v_SllDM.js","./assets/text-BKAaFxjk.js","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest"];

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
