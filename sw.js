/* global self, caches, fetch, Request, URL */
const CACHE = 'holdem-solo-3ba125803b03';
const FILES = ["./","./assets/AdvicePanel-dEjcesPm.js","./assets/Analyze-BaG7HZZZ.css","./assets/Analyze-C7qmdw8c.js","./assets/Chips-CuJG1tOo.js","./assets/Daily-BTFWJWPt.js","./assets/Deal-BnHPKKFX.js","./assets/Exercises-CCr4mY6_.js","./assets/Home-A1-_EfY8.js","./assets/Learn-BUinW1Wo.css","./assets/Learn-BoLbAMw7.js","./assets/Library-D5bA5zYu.css","./assets/Library-D6VrqCvh.js","./assets/Play-CCwn5Nam.js","./assets/Play-D1w0NF1v.css","./assets/PuzzleItem-XC2LkGVX.js","./assets/Puzzles-CmO6R4d-.css","./assets/Puzzles-D46d9SO0.js","./assets/QuestionView-B71Kbum8.js","./assets/Settings-CRbDdWBP.js","./assets/Stats-ZgJ1tkHY.js","./assets/StreetMark-S3l-zYlq.js","./assets/Study-D083Obi0.css","./assets/Study-sgiPUq47.js","./assets/action-D4nR5RNX.css","./assets/backup-C7p6RJFG.js","./assets/bank-2q-wZUFo.js","./assets/bb-face-btn-CZfKfqGt.json","./assets/bb-face-co-Dc2cvFdD.json","./assets/bb-face-hj-C-kkEch3.json","./assets/bb-face-utg-CBF2tn0d.json","./assets/besley-extra-wght-normal-BjKnrNdm.woff2","./assets/besley-latin-ext-wght-normal-DOLSWZ-A.woff2","./assets/besley-latin-wght-normal-Bshpr3Lv.woff2","./assets/btn-face-co-BLkE__rh.json","./assets/btn-face-utg-44Oxsv5B.json","./assets/cards-field-DzfJgh5b.css","./assets/cartes-kbxK4rdb.woff2","./assets/chart-memory-CRV8LRlb.js","./assets/chevron-last-2f8pW-DN.js","./assets/commun-DydsmCiJ.js","./assets/compute.worker-BPQd__lD.js","./assets/daily-G_vW0lxi.js","./assets/daily-puzzles-CPM_nZft.js","./assets/glossary-rdKu1B2F.js","./assets/grid-dEfCESSR.css","./assets/index-DSrkQHMx.js","./assets/index-uo0id9nz.css","./assets/instrument-sans-latin-ext-wght-normal-B5bTHO_g.woff2","./assets/instrument-sans-latin-wght-normal-BbzFLZTg.woff2","./assets/lessons-C2JqtuEN.js","./assets/paths-DeooO5Mx.js","./assets/puzzle-zrqGqyCM.wasm","./assets/puzzle.worker-Bi7sMR_t.js","./assets/puzzles-BbecmKq_.js","./assets/puzzles-Dy9GDyRr.js","./assets/ranges-B04MUG9f.js","./assets/sb-contre-bb-BXiu15CE.json","./assets/sb-face-btn-CDaGwTNC.json","./assets/sb-face-co-D4Qscnku.json","./assets/scenario-DY8o04Kg.js","./assets/scenarios-mMfiy45U.js","./assets/solver-BRIdqH_5.wasm","./assets/solver.worker-DzGircbe.js","./assets/stats-UzL1SyxJ.css","./assets/strength-CmSa2iHq.js","./assets/study.worker-Dac4i714.js","./assets/tete-a-tete-100-CVWLw6Eo.json","./assets/tete-a-tete-15-D7qhYaHT.json","./assets/tete-a-tete-150-BdE0C2B1.json","./assets/tete-a-tete-20-CAjtKmYt.json","./assets/tete-a-tete-200-BOMWKzZi.json","./assets/tete-a-tete-30-36qQvhyj.json","./assets/tete-a-tete-40-z14MNNCn.json","./assets/tete-a-tete-60-DaDhrklu.json","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest"];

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
