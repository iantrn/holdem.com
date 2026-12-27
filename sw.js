/* global self, caches, fetch, Request, URL */
const CACHE = 'holdem-solo-54e5fd54e5a2';
const FILES = ["./","./assets/AdvicePanel-BkWtQlfw.js","./assets/Analyze-BMqyn0_X.js","./assets/Analyze-BaG7HZZZ.css","./assets/Chips-BYkKzwm6.js","./assets/Daily-BIcuSWDp.js","./assets/Deal-BKmWc84H.js","./assets/Exercises-D3sohaFQ.js","./assets/Home-skHjXoCJ.js","./assets/Learn-BUinW1Wo.css","./assets/Learn-BvyPxEru.js","./assets/Library-D2kAkabt.js","./assets/Library-D5bA5zYu.css","./assets/Play-C0yZxY_I.js","./assets/Play-D1w0NF1v.css","./assets/PuzzleItem-B-j8fDek.js","./assets/Puzzles-Bx3rKEUe.js","./assets/Puzzles-CmO6R4d-.css","./assets/QuestionView-Bo6nqx5G.js","./assets/Settings-BWKt8gsk.js","./assets/Stats-CvD4ggTt.js","./assets/StreetMark-ws7w7s_d.js","./assets/Study-CqYTHI0r.css","./assets/Study-DN0BUHVC.js","./assets/action-D4nR5RNX.css","./assets/backup-wK_D3V2J.js","./assets/bank-CNuz6eQF.js","./assets/bb-face-btn-CZfKfqGt.json","./assets/bb-face-co-Dc2cvFdD.json","./assets/bb-face-hj-C-kkEch3.json","./assets/bb-face-utg-CBF2tn0d.json","./assets/besley-extra-wght-normal-BjKnrNdm.woff2","./assets/besley-latin-ext-wght-normal-DOLSWZ-A.woff2","./assets/besley-latin-wght-normal-Bshpr3Lv.woff2","./assets/btn-face-co-BLkE__rh.json","./assets/btn-face-utg-44Oxsv5B.json","./assets/cards-field-u_q3iWZ8.css","./assets/chart-memory-CHMsdeNx.js","./assets/chevron-last-1PRbTXow.js","./assets/commun-C2-5GTds.js","./assets/compute.worker-BPQd__lD.js","./assets/daily-edN-etv-.js","./assets/daily-puzzles-Du4HUOlA.js","./assets/glossary-rdKu1B2F.js","./assets/grid-dEfCESSR.css","./assets/index-BDROrW5q.js","./assets/index-MOU1zf2L.css","./assets/instrument-sans-latin-ext-wght-normal-B5bTHO_g.woff2","./assets/instrument-sans-latin-wght-normal-BbzFLZTg.woff2","./assets/lessons-C2JqtuEN.js","./assets/paths-DNzOkcwt.js","./assets/puzzle-zrqGqyCM.wasm","./assets/puzzle.worker-Bi7sMR_t.js","./assets/puzzles-9nLY1OqJ.js","./assets/puzzles-Dy9GDyRr.js","./assets/ranges-BVQbr6Km.js","./assets/sb-contre-bb-BXiu15CE.json","./assets/sb-face-btn-CDaGwTNC.json","./assets/sb-face-co-D4Qscnku.json","./assets/scenario-BhLpm2dv.js","./assets/scenarios-mMfiy45U.js","./assets/solver-BRIdqH_5.wasm","./assets/solver.worker-DzGircbe.js","./assets/stats-UzL1SyxJ.css","./assets/strength-DMUOvFeg.js","./assets/study.worker-Dac4i714.js","./assets/tete-a-tete-100-CVWLw6Eo.json","./assets/tete-a-tete-15-D7qhYaHT.json","./assets/tete-a-tete-150-BdE0C2B1.json","./assets/tete-a-tete-20-CAjtKmYt.json","./assets/tete-a-tete-200-BOMWKzZi.json","./assets/tete-a-tete-30-36qQvhyj.json","./assets/tete-a-tete-40-z14MNNCn.json","./assets/tete-a-tete-60-DaDhrklu.json","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest"];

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
