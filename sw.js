/* global self, caches, fetch, Request, URL */
const CACHE = 'holdem-solo-b479fad1169b';
const FILES = ["./","./assets/AdvicePanel-CESdiVid.js","./assets/Analyze-BaG7HZZZ.css","./assets/Analyze-CPepJxug.js","./assets/Chips-CvIH_iIp.js","./assets/Daily-D8Z8BE9_.js","./assets/Deal-3y1wdOhI.js","./assets/Exercises-D-PA1DVW.js","./assets/Home-C73o0qtB.js","./assets/Learn-2EaX7x2n.js","./assets/Learn-BUinW1Wo.css","./assets/Library-BQVa7f4O.js","./assets/Library-D5bA5zYu.css","./assets/Play-BPBX_Xmq.js","./assets/Play-CI61hI0E.css","./assets/PuzzleItem-fV9l9dMg.js","./assets/Puzzles-CmO6R4d-.css","./assets/Puzzles-CwWkV_Ii.js","./assets/QuestionView-CjM4p58q.js","./assets/Settings-BSZr-VGa.js","./assets/Stats-cBlkvMZ-.js","./assets/StreetMark-C408C632.js","./assets/Study-BdvmGPZO.css","./assets/Study-KRBf9H6A.js","./assets/action-BaQ6CtTK.css","./assets/backup-CAOvNciB.js","./assets/bank-NWnVBiMl.js","./assets/bb-face-btn-CZfKfqGt.json","./assets/bb-face-co-Dc2cvFdD.json","./assets/bb-face-hj-C-kkEch3.json","./assets/bb-face-utg-CBF2tn0d.json","./assets/besley-extra-wght-normal-BjKnrNdm.woff2","./assets/besley-latin-ext-wght-normal-DOLSWZ-A.woff2","./assets/besley-latin-wght-normal-Bshpr3Lv.woff2","./assets/btn-face-co-BLkE__rh.json","./assets/btn-face-utg-44Oxsv5B.json","./assets/cards-field-DzfJgh5b.css","./assets/cartes-kbxK4rdb.woff2","./assets/chart-memory-CHrut-Ed.js","./assets/chevron-last-DCM3yMPG.js","./assets/commun-d1M1F3EX.js","./assets/compute.worker-BPQd__lD.js","./assets/daily-DVrw9eCY.js","./assets/daily-puzzles-qkgz7iyx.js","./assets/glossary-rdKu1B2F.js","./assets/grid-dEfCESSR.css","./assets/index-CCvCCThe.js","./assets/index-CesEsknV.css","./assets/instrument-sans-latin-ext-wght-normal-B5bTHO_g.woff2","./assets/instrument-sans-latin-wght-normal-BbzFLZTg.woff2","./assets/lessons-C2JqtuEN.js","./assets/paths-DV4aQFH3.js","./assets/puzzle-zrqGqyCM.wasm","./assets/puzzle.worker-Bi7sMR_t.js","./assets/puzzles-B8m9tcnZ.js","./assets/puzzles-Dy9GDyRr.js","./assets/ranges-CSw-h8D1.js","./assets/sb-contre-bb-BXiu15CE.json","./assets/sb-face-btn-CDaGwTNC.json","./assets/sb-face-co-D4Qscnku.json","./assets/scenario-D_Q15GXC.js","./assets/scenarios-mMfiy45U.js","./assets/solver-BRIdqH_5.wasm","./assets/solver.worker-DzGircbe.js","./assets/stats-UzL1SyxJ.css","./assets/strength-CjkNru6m.js","./assets/study.worker-Dac4i714.js","./assets/tete-a-tete-100-CVWLw6Eo.json","./assets/tete-a-tete-15-D7qhYaHT.json","./assets/tete-a-tete-150-BdE0C2B1.json","./assets/tete-a-tete-20-CAjtKmYt.json","./assets/tete-a-tete-200-BOMWKzZi.json","./assets/tete-a-tete-30-36qQvhyj.json","./assets/tete-a-tete-40-z14MNNCn.json","./assets/tete-a-tete-60-DaDhrklu.json","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest"];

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
