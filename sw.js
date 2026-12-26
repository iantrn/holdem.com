/* global self, caches, fetch, Request, URL */
const CACHE = 'holdem-solo-db02d2311f48';
const FILES = ["./","./assets/AdvicePanel-CzdY-nFh.js","./assets/Analyze-CL_HTv6O.js","./assets/Analyze-D7CIrsnz.css","./assets/Exercises-BJebrHqj.js","./assets/Home-Dz1gfCrP.js","./assets/Learn-BifUq3l4.css","./assets/Learn-DPypyh1p.js","./assets/Library-BpWHM5zw.css","./assets/Library-CyIvd2UX.js","./assets/Play-BsuBdMlL.js","./assets/Play-Ds_0WaAH.css","./assets/Puzzles-B380zDDc.css","./assets/Puzzles-BPajRRue.js","./assets/Settings-_WG7RGeo.js","./assets/Stats--zj0d02h.js","./assets/Study-CA8_pXmk.css","./assets/Study-CrnJ-2JG.js","./assets/action-WTHdJkqP.css","./assets/backup-DGS04g3v.js","./assets/bank-D_ylxBqZ.js","./assets/bb-face-btn-CZfKfqGt.json","./assets/bb-face-co-Dc2cvFdD.json","./assets/bb-face-hj-C-kkEch3.json","./assets/bb-face-utg-CBF2tn0d.json","./assets/bricolage-grotesque-latin-ext-wght-normal-BzvOKk0a.woff2","./assets/bricolage-grotesque-latin-wght-normal-CSj8YlpE.woff2","./assets/bricolage-grotesque-vietnamese-wght-normal-CP_kUC2S.woff2","./assets/btn-face-co-BLkE__rh.json","./assets/btn-face-utg-44Oxsv5B.json","./assets/cards-field-BnOB6RPz.css","./assets/chart-memory-BBiQFCBU.js","./assets/chevron-last-Dmo0TW68.js","./assets/commun-DTrO_llq.js","./assets/compute.worker-D1Rs24CF.js","./assets/grid-B1EauXmS.css","./assets/index-RDabQClv.js","./assets/index-c9yFQNPb.css","./assets/instrument-sans-latin-ext-wght-normal-B5bTHO_g.woff2","./assets/instrument-sans-latin-wght-normal-BbzFLZTg.woff2","./assets/lessons-Cop5xoRx.js","./assets/my-hand-CaogF2dD.js","./assets/paths-DOD9C-Jz.js","./assets/pushfold-Dqdj3Gzn.js","./assets/puzzle-zrqGqyCM.wasm","./assets/puzzle.worker-Bi7sMR_t.js","./assets/ranges-DPaZrLVt.js","./assets/sb-contre-bb-BXiu15CE.json","./assets/sb-face-btn-CDaGwTNC.json","./assets/sb-face-co-D4Qscnku.json","./assets/scenario-ChKXKDJD.js","./assets/scenarios-90PnAsha.js","./assets/situation-BivVqmO_.js","./assets/solver-BRIdqH_5.wasm","./assets/solver.worker-DzGircbe.js","./assets/stats-CS1fY66o.css","./assets/study.worker-Dac4i714.js","./assets/tete-a-tete-100-CVWLw6Eo.json","./assets/tete-a-tete-15-D7qhYaHT.json","./assets/tete-a-tete-150-BdE0C2B1.json","./assets/tete-a-tete-20-CAjtKmYt.json","./assets/tete-a-tete-200-BOMWKzZi.json","./assets/tete-a-tete-30-36qQvhyj.json","./assets/tete-a-tete-40-z14MNNCn.json","./assets/tete-a-tete-60-DaDhrklu.json","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest"];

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
