/* global self, caches, fetch, Request, URL */
const CACHE = 'holdem-solo-457862587d17';
const FILES = ["./","./assets/AdvicePanel-BZfvpByP.js","./assets/Analyze-BL7tuWAE.js","./assets/Analyze-BaG7HZZZ.css","./assets/Chips-Bn0OY8Op.js","./assets/Daily-DzoY5IfT.js","./assets/Deal-DBDJcIGY.js","./assets/Exercises-BNNOBIdn.js","./assets/Home-DySbSfcy.js","./assets/Learn-BUinW1Wo.css","./assets/Learn-DbSX4Af-.js","./assets/Library-Lq2fpwrA.js","./assets/Play-CI61hI0E.css","./assets/Play-ZQKrIsGX.js","./assets/PuzzleItem-DQ-0nTRs.js","./assets/Puzzles-CmO6R4d-.css","./assets/Puzzles-DePh-PvV.js","./assets/QuestionView-BKB6ID7x.js","./assets/Settings-D6cQTdme.js","./assets/Stats-BIZNQWzc.js","./assets/StreetMark-FiI5uLp5.js","./assets/Study-3siekEC5.css","./assets/Study-DtYV8LQV.js","./assets/action-BaQ6CtTK.css","./assets/backup-BG68WAsl.js","./assets/bank-sDeDqcCa.js","./assets/bb-face-btn-CZfKfqGt.json","./assets/bb-face-co-Dc2cvFdD.json","./assets/bb-face-hj-C-kkEch3.json","./assets/bb-face-utg-CBF2tn0d.json","./assets/besley-extra-wght-normal-BjKnrNdm.woff2","./assets/besley-latin-ext-wght-normal-DOLSWZ-A.woff2","./assets/besley-latin-wght-normal-Bshpr3Lv.woff2","./assets/btn-face-co-BLkE__rh.json","./assets/btn-face-utg-44Oxsv5B.json","./assets/cards-field-DzfJgh5b.css","./assets/cartes-kbxK4rdb.woff2","./assets/chart-memory-BVai2_Hq.js","./assets/chevron-last-Bozw825g.js","./assets/commun-DsdsK_Jt.js","./assets/compute.worker-_N6B-VKh.js","./assets/daily-PLSeWUhW.js","./assets/daily-puzzles-CmFyUGd0.js","./assets/glossary-rdKu1B2F.js","./assets/grid-BcznMWbc.css","./assets/index-DcYBUucn.js","./assets/index-mODoLVVS.css","./assets/instrument-sans-latin-ext-wght-normal-B5bTHO_g.woff2","./assets/instrument-sans-latin-wght-normal-BbzFLZTg.woff2","./assets/lessons-C2JqtuEN.js","./assets/library-D5bA5zYu.css","./assets/paths-DXC-Oui6.js","./assets/puzzle-hCCCd9U7.wasm","./assets/puzzle.worker-B_oOG0ek.js","./assets/puzzles-Dy9GDyRr.js","./assets/puzzles-bXCTyy6K.js","./assets/ranges-DKMkrcEI.js","./assets/sb-contre-bb-BXiu15CE.json","./assets/sb-face-btn-CDaGwTNC.json","./assets/sb-face-co-D4Qscnku.json","./assets/scenario-D4tFFHT1.js","./assets/scenarios-mMfiy45U.js","./assets/solver-CWwfia-8.wasm","./assets/solver.worker-DNk1o_qb.js","./assets/stats-UzL1SyxJ.css","./assets/strength-U2groGcP.js","./assets/study.worker-2fFBCtG8.js","./assets/tete-a-tete-100-CVWLw6Eo.json","./assets/tete-a-tete-15-D7qhYaHT.json","./assets/tete-a-tete-150-BdE0C2B1.json","./assets/tete-a-tete-20-CAjtKmYt.json","./assets/tete-a-tete-200-BOMWKzZi.json","./assets/tete-a-tete-30-36qQvhyj.json","./assets/tete-a-tete-40-z14MNNCn.json","./assets/tete-a-tete-60-DaDhrklu.json","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest"];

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
