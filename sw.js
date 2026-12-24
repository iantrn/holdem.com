/* global self, caches, fetch, Request, URL */
const CACHE = 'holdem-solo-cf7ae358825f';
const FILES = ["./","./assets/AdvicePanel-C6iAqQ4y.js","./assets/AdvicePanel-CVIvV-Of.css","./assets/Analyze-BKobrKg6.js","./assets/Analyze-BpsvS8Z2.css","./assets/CardField-B1lPnPdH.js","./assets/CardField-BnOB6RPz.css","./assets/ConfirmButton-DMkopKi8.js","./assets/Decisions-iMU19lsT.js","./assets/Exercises-Di6CWos_.js","./assets/Home-RUN_hDdn.js","./assets/Learn-BbxXAwJm.js","./assets/Learn-BifUq3l4.css","./assets/Library-Ba2bokRR.js","./assets/Library-DtNUpR_4.css","./assets/Play-BhwjgXoy.css","./assets/Play-BwKePrJ0.js","./assets/PokerTable-BA4gD_KS.js","./assets/RangeGrid-B1EauXmS.css","./assets/RangeGrid-DzGp5eRS.js","./assets/Rate-CS1fY66o.css","./assets/Rate-DVhk9Gw7.js","./assets/Settings-Bk6Q7IWC.js","./assets/Stats-BtGPo7I4.js","./assets/Study--ODnZo6i.css","./assets/Study-CmkgwteY.js","./assets/TagsField-CipvlucA.js","./assets/Verdict-z44zrfVV.js","./assets/backup-7A1IgZpJ.js","./assets/bank-BpS_yK-f.js","./assets/bb-face-btn-CZfKfqGt.json","./assets/bb-face-co-Dc2cvFdD.json","./assets/bb-face-hj-C-kkEch3.json","./assets/bb-face-utg-CBF2tn0d.json","./assets/bricolage-grotesque-latin-ext-wght-normal-BzvOKk0a.woff2","./assets/bricolage-grotesque-latin-wght-normal-CSj8YlpE.woff2","./assets/bricolage-grotesque-vietnamese-wght-normal-CP_kUC2S.woff2","./assets/btn-face-co-BLkE__rh.json","./assets/btn-face-utg-44Oxsv5B.json","./assets/chart-memory-DtOamjX2.js","./assets/clock-cMrAsbdt.js","./assets/compute-eJElpuUt.js","./assets/compute.worker-C7LWEEjx.js","./assets/download-Bz4eHsKu.js","./assets/index-FszBdox7.js","./assets/index-WWHL3bMf.css","./assets/instrument-sans-latin-ext-wght-normal-B5bTHO_g.woff2","./assets/instrument-sans-latin-wght-normal-BbzFLZTg.woff2","./assets/lessons-Cop5xoRx.js","./assets/paths-CvaPWvOX.js","./assets/record-IQnvn_KI.js","./assets/sb-contre-bb-BXiu15CE.json","./assets/sb-face-btn-CDaGwTNC.json","./assets/sb-face-co-D4Qscnku.json","./assets/scenarios-90PnAsha.js","./assets/solver-CIER6xdG.wasm","./assets/solver.worker-EyssMmo5.js","./assets/stats-wj5FQOnP.js","./assets/study.worker-DRs4Buup.js","./assets/tete-a-tete-100-CVWLw6Eo.json","./assets/tete-a-tete-15-D7qhYaHT.json","./assets/tete-a-tete-150-BdE0C2B1.json","./assets/tete-a-tete-20-CAjtKmYt.json","./assets/tete-a-tete-200-BOMWKzZi.json","./assets/tete-a-tete-30-36qQvhyj.json","./assets/tete-a-tete-40-z14MNNCn.json","./assets/tete-a-tete-60-DaDhrklu.json","./assets/text-Dpntp5l1.js","./assets/titles-B7pFcO8x.js","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest"];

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
