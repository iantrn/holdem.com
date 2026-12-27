/* global self, caches, fetch, Request, URL */
const CACHE = 'holdem-solo-cafc21ce82eb';
const FILES = ["./","./assets/AdvicePanel-BRIGyg7W.js","./assets/Analyze-BaG7HZZZ.css","./assets/Analyze-NPpjBItQ.js","./assets/Chips-DUdVwCfh.js","./assets/Daily-C5ofIDjP.js","./assets/Deal-BHrCW0_j.js","./assets/Exercises-DSuMGx_i.js","./assets/Home-Djj0k9hF.js","./assets/Learn-BUinW1Wo.css","./assets/Learn-DLjF9Rhq.js","./assets/Library-Be9hJgoS.js","./assets/Library-D5bA5zYu.css","./assets/Play-Blsrv9Ln.js","./assets/Play-D1w0NF1v.css","./assets/PuzzleItem-BNuQqeDA.js","./assets/Puzzles-CmO6R4d-.css","./assets/Puzzles-t40oIsFK.js","./assets/QuestionView-_GyjGxeH.js","./assets/Settings-DmoeX7PY.js","./assets/Stats-Cyqy0YLI.js","./assets/StreetMark-DTRkLxOT.js","./assets/Study-D083Obi0.css","./assets/Study-DJxemtkL.js","./assets/action-D4nR5RNX.css","./assets/backup-C_lT45Sf.js","./assets/bank-4du7eZD4.js","./assets/bb-face-btn-CZfKfqGt.json","./assets/bb-face-co-Dc2cvFdD.json","./assets/bb-face-hj-C-kkEch3.json","./assets/bb-face-utg-CBF2tn0d.json","./assets/besley-extra-wght-normal-BjKnrNdm.woff2","./assets/besley-latin-ext-wght-normal-DOLSWZ-A.woff2","./assets/besley-latin-wght-normal-Bshpr3Lv.woff2","./assets/btn-face-co-BLkE__rh.json","./assets/btn-face-utg-44Oxsv5B.json","./assets/cards-field-u_q3iWZ8.css","./assets/chart-memory-D1Ggdxti.js","./assets/chevron-last-BFh0pHQ2.js","./assets/commun-kkaOPoyk.js","./assets/compute.worker-BPQd__lD.js","./assets/daily-DKaTqAjU.js","./assets/daily-puzzles-DgycRtJ4.js","./assets/glossary-rdKu1B2F.js","./assets/grid-dEfCESSR.css","./assets/index-BlzRZNuF.css","./assets/index-CD_9PlpP.js","./assets/instrument-sans-latin-ext-wght-normal-B5bTHO_g.woff2","./assets/instrument-sans-latin-wght-normal-BbzFLZTg.woff2","./assets/lessons-C2JqtuEN.js","./assets/paths-ssImaeyV.js","./assets/puzzle-zrqGqyCM.wasm","./assets/puzzle.worker-Bi7sMR_t.js","./assets/puzzles-C3D_6fWy.js","./assets/puzzles-Dy9GDyRr.js","./assets/ranges-Cj2ffruq.js","./assets/sb-contre-bb-BXiu15CE.json","./assets/sb-face-btn-CDaGwTNC.json","./assets/sb-face-co-D4Qscnku.json","./assets/scenario-Drz1xLiu.js","./assets/scenarios-mMfiy45U.js","./assets/solver-BRIdqH_5.wasm","./assets/solver.worker-DzGircbe.js","./assets/stats-UzL1SyxJ.css","./assets/strength-CN6U9DS8.js","./assets/study.worker-Dac4i714.js","./assets/tete-a-tete-100-CVWLw6Eo.json","./assets/tete-a-tete-15-D7qhYaHT.json","./assets/tete-a-tete-150-BdE0C2B1.json","./assets/tete-a-tete-20-CAjtKmYt.json","./assets/tete-a-tete-200-BOMWKzZi.json","./assets/tete-a-tete-30-36qQvhyj.json","./assets/tete-a-tete-40-z14MNNCn.json","./assets/tete-a-tete-60-DaDhrklu.json","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest"];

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
