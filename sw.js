/* global self, caches, fetch, Request, URL */
const CACHE = 'holdem-solo-09351ffa7ff8';
const FILES = ["./","./assets/AdvicePanel-06mXQTyp.js","./assets/Analyze-D7CIrsnz.css","./assets/Analyze-q200WI3M.js","./assets/Daily---NmYlwn.js","./assets/Exercises-QeEknbKO.js","./assets/Home-Dxsqon1D.js","./assets/Learn-BifUq3l4.css","./assets/Learn-CLYQHS6b.js","./assets/Library-Bi0lWg6m.js","./assets/Library-BpWHM5zw.css","./assets/Play-Dl3M7mCm.js","./assets/Play-why8A--b.css","./assets/PuzzleItem-3khx8lN2.js","./assets/Puzzles-D160i_DL.js","./assets/Puzzles-Xk3dhk6D.css","./assets/QuestionView-BlRE91Hh.js","./assets/Settings-D2lQwot8.js","./assets/Stats-DzFbFhqo.js","./assets/Study-CA8_pXmk.css","./assets/Study-D7w4xvaT.js","./assets/action-WTHdJkqP.css","./assets/backup-Dbr2uKuy.js","./assets/bank-CIiuwIfy.js","./assets/bb-face-btn-CZfKfqGt.json","./assets/bb-face-co-Dc2cvFdD.json","./assets/bb-face-hj-C-kkEch3.json","./assets/bb-face-utg-CBF2tn0d.json","./assets/bricolage-grotesque-latin-ext-wght-normal-BzvOKk0a.woff2","./assets/bricolage-grotesque-latin-wght-normal-CSj8YlpE.woff2","./assets/bricolage-grotesque-vietnamese-wght-normal-CP_kUC2S.woff2","./assets/btn-face-co-BLkE__rh.json","./assets/btn-face-utg-44Oxsv5B.json","./assets/cards-field-BnOB6RPz.css","./assets/chart-memory-6U8Te2Z6.js","./assets/chevron-last-LZrHj7oD.js","./assets/commun-Damnsyjm.js","./assets/compute.worker-BPQd__lD.js","./assets/daily-D0KDVEjk.js","./assets/daily-puzzles-DWP2mY23.js","./assets/glossary-rdKu1B2F.js","./assets/grid-B1EauXmS.css","./assets/index-CBVXGvXA.css","./assets/index-D2n2hjlB.js","./assets/instrument-sans-latin-ext-wght-normal-B5bTHO_g.woff2","./assets/instrument-sans-latin-wght-normal-BbzFLZTg.woff2","./assets/lessons-C2JqtuEN.js","./assets/my-hand-BFZdai_A.js","./assets/paths-NGVLuIbC.js","./assets/puzzle-zrqGqyCM.wasm","./assets/puzzle.worker-Bi7sMR_t.js","./assets/puzzles-BqFDxQ0Q.js","./assets/puzzles-Dy9GDyRr.js","./assets/ranges-Ctnl3e8R.js","./assets/sb-contre-bb-BXiu15CE.json","./assets/sb-face-btn-CDaGwTNC.json","./assets/sb-face-co-D4Qscnku.json","./assets/scenario-mHQ8dCOr.js","./assets/scenarios-mMfiy45U.js","./assets/situation-CT2AfYRp.js","./assets/solver-BRIdqH_5.wasm","./assets/solver.worker-DzGircbe.js","./assets/stats-C8iIUlB5.css","./assets/strength-DSdfDirq.js","./assets/study.worker-Dac4i714.js","./assets/tete-a-tete-100-CVWLw6Eo.json","./assets/tete-a-tete-15-D7qhYaHT.json","./assets/tete-a-tete-150-BdE0C2B1.json","./assets/tete-a-tete-20-CAjtKmYt.json","./assets/tete-a-tete-200-BOMWKzZi.json","./assets/tete-a-tete-30-36qQvhyj.json","./assets/tete-a-tete-40-z14MNNCn.json","./assets/tete-a-tete-60-DaDhrklu.json","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest"];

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
