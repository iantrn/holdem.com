/* global self, caches, fetch, Request, URL */
const CACHE = 'holdem-solo-9fa2c9906ce4';
const FILES = ["./","./assets/AdvicePanel-CVIvV-Of.css","./assets/AdvicePanel-Crm9V92h.js","./assets/Analyze-BpsvS8Z2.css","./assets/Analyze-dGi62puW.js","./assets/CardField-BnOB6RPz.css","./assets/CardField-iib5k0pV.js","./assets/ConfirmButton-CjK-OZHU.js","./assets/Decisions-B87OdpJL.js","./assets/Exercises-BV8a9Oe4.js","./assets/Home-DD7siaaJ.js","./assets/Learn-BifUq3l4.css","./assets/Learn-DLMj7G_9.js","./assets/Library-DOPb34bB.js","./assets/Library-DtNUpR_4.css","./assets/Play-CizJP_3q.js","./assets/Play-CvUQhOL4.css","./assets/PokerTable-DeZJSAUu.js","./assets/RangeGrid-B1EauXmS.css","./assets/RangeGrid-BnCKCNq-.js","./assets/Rate-CS1fY66o.css","./assets/Rate-DbWk6mwQ.js","./assets/Settings-wgzuDSrO.js","./assets/Stats-BCm_rdTi.js","./assets/Study-CNtYW46E.js","./assets/Study-CV7BmQf9.css","./assets/TagsField-Cqqe_hRE.js","./assets/Verdict-CiMDyEit.js","./assets/backup-NQx9L-vP.js","./assets/bank-DlkA_Ot9.js","./assets/bb-face-btn-CZfKfqGt.json","./assets/bb-face-co-Dc2cvFdD.json","./assets/bb-face-hj-C-kkEch3.json","./assets/bb-face-utg-CBF2tn0d.json","./assets/bricolage-grotesque-latin-ext-wght-normal-BzvOKk0a.woff2","./assets/bricolage-grotesque-latin-wght-normal-CSj8YlpE.woff2","./assets/bricolage-grotesque-vietnamese-wght-normal-CP_kUC2S.woff2","./assets/btn-face-co-BLkE__rh.json","./assets/btn-face-utg-44Oxsv5B.json","./assets/chart-memory-CxCGIFog.js","./assets/clock-DNu4THbC.js","./assets/compute-eJElpuUt.js","./assets/compute.worker-C7LWEEjx.js","./assets/download-Bz4eHsKu.js","./assets/index-CQNWjllc.js","./assets/index-CzhgaM-q.css","./assets/instrument-sans-latin-ext-wght-normal-B5bTHO_g.woff2","./assets/instrument-sans-latin-wght-normal-BbzFLZTg.woff2","./assets/lessons-Cop5xoRx.js","./assets/paths-Bic0BprY.js","./assets/record-3NQGFmzc.js","./assets/sb-contre-bb-BXiu15CE.json","./assets/sb-face-btn-CDaGwTNC.json","./assets/sb-face-co-D4Qscnku.json","./assets/scenarios-90PnAsha.js","./assets/solver-Cz1RvbCE.wasm","./assets/solver.worker-usNYNBtj.js","./assets/stats-BElwZ4ob.js","./assets/tete-a-tete-100-CVWLw6Eo.json","./assets/tete-a-tete-15-D7qhYaHT.json","./assets/tete-a-tete-150-BdE0C2B1.json","./assets/tete-a-tete-20-CAjtKmYt.json","./assets/tete-a-tete-200-BOMWKzZi.json","./assets/tete-a-tete-30-36qQvhyj.json","./assets/tete-a-tete-40-z14MNNCn.json","./assets/tete-a-tete-60-DaDhrklu.json","./assets/text-CAdW-uMw.js","./assets/titles-B7pFcO8x.js","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest"];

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
