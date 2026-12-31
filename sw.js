/* global self, caches, fetch, Request, URL */
const CACHE = 'holdem-solo-57fe30a52a92';
const FILES = ["./","./assets/AdvicePanel-BT8lYLs6.js","./assets/Analyze-BaG7HZZZ.css","./assets/Analyze-GvpmPQp8.js","./assets/Chips-Cm362w4J.js","./assets/Daily-JYhJKxMn.js","./assets/Deal-DHfoWU1b.js","./assets/Exercises-NowV3nQh.js","./assets/Home-pOXHN41C.js","./assets/Learn-BUinW1Wo.css","./assets/Learn-Dxyzrsw7.js","./assets/Library-Bie8qd8M.js","./assets/Library-D5bA5zYu.css","./assets/Play-CI61hI0E.css","./assets/Play-D8s6cOcW.js","./assets/PuzzleItem-BkOrFNc2.js","./assets/Puzzles-CmO6R4d-.css","./assets/Puzzles-DCo7h5OG.js","./assets/QuestionView-LpPUEdSJ.js","./assets/Settings-FpGC1ROz.js","./assets/Stats-CBPHVqZy.js","./assets/StreetMark-CJ4wZ_iu.js","./assets/Study-BIsDnupE.js","./assets/Study-BdvmGPZO.css","./assets/action-BaQ6CtTK.css","./assets/backup-CjGqZyc1.js","./assets/bank-DXdc_RdZ.js","./assets/bb-face-btn-CZfKfqGt.json","./assets/bb-face-co-Dc2cvFdD.json","./assets/bb-face-hj-C-kkEch3.json","./assets/bb-face-utg-CBF2tn0d.json","./assets/besley-extra-wght-normal-BjKnrNdm.woff2","./assets/besley-latin-ext-wght-normal-DOLSWZ-A.woff2","./assets/besley-latin-wght-normal-Bshpr3Lv.woff2","./assets/btn-face-co-BLkE__rh.json","./assets/btn-face-utg-44Oxsv5B.json","./assets/cards-field-DzfJgh5b.css","./assets/cartes-kbxK4rdb.woff2","./assets/chart-memory--X5rCmh1.js","./assets/chevron-last-No92gaM9.js","./assets/commun-CutLhPh9.js","./assets/compute.worker-BPQd__lD.js","./assets/daily-BvChq8cd.js","./assets/daily-puzzles-B0_SnWpB.js","./assets/glossary-rdKu1B2F.js","./assets/grid-dEfCESSR.css","./assets/index-BGewpS2t.js","./assets/index-CesEsknV.css","./assets/instrument-sans-latin-ext-wght-normal-B5bTHO_g.woff2","./assets/instrument-sans-latin-wght-normal-BbzFLZTg.woff2","./assets/lessons-C2JqtuEN.js","./assets/paths-DW04Mr8P.js","./assets/puzzle-hCCCd9U7.wasm","./assets/puzzle.worker-DEoxkR9c.js","./assets/puzzles-BDOgI43k.js","./assets/puzzles-Dy9GDyRr.js","./assets/ranges-_BnY25qO.js","./assets/sb-contre-bb-BXiu15CE.json","./assets/sb-face-btn-CDaGwTNC.json","./assets/sb-face-co-D4Qscnku.json","./assets/scenario-CpjUVP3Q.js","./assets/scenarios-mMfiy45U.js","./assets/solver-BwLJNI7T.wasm","./assets/solver.worker-9TIao7R9.js","./assets/stats-UzL1SyxJ.css","./assets/strength-c6j5q4h-.js","./assets/study.worker-CeHTT4-v.js","./assets/tete-a-tete-100-CVWLw6Eo.json","./assets/tete-a-tete-15-D7qhYaHT.json","./assets/tete-a-tete-150-BdE0C2B1.json","./assets/tete-a-tete-20-CAjtKmYt.json","./assets/tete-a-tete-200-BOMWKzZi.json","./assets/tete-a-tete-30-36qQvhyj.json","./assets/tete-a-tete-40-z14MNNCn.json","./assets/tete-a-tete-60-DaDhrklu.json","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest"];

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
