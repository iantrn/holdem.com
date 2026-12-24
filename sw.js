/* global self, caches, fetch, Request, URL */
const CACHE = 'holdem-solo-cc78460a3aed';
const FILES = ["./","./assets/AdvicePanel-CVIvV-Of.css","./assets/AdvicePanel-CktzQ98N.js","./assets/Analyze-BpsvS8Z2.css","./assets/Analyze-c0mH2nNC.js","./assets/CardField-BnOB6RPz.css","./assets/CardField-BrSeJr-4.js","./assets/ConfirmButton-D9Ztejae.js","./assets/Decisions-BxuTiPtq.js","./assets/Exercises-BbgQH5uM.js","./assets/Home-Dl60CsW6.js","./assets/Learn-BifUq3l4.css","./assets/Learn-CG4G3EAI.js","./assets/Library-6ApHQovv.js","./assets/Library-DtNUpR_4.css","./assets/Play-BhwjgXoy.css","./assets/Play-CA9E4FSX.js","./assets/PokerTable-XmHEuyPY.js","./assets/RangeGrid-B1EauXmS.css","./assets/RangeGrid-ran8ZaY_.js","./assets/Rate-CS1fY66o.css","./assets/Rate-Ce9TH21K.js","./assets/Settings-B8Z3EfXc.js","./assets/Stats-SyxkK07j.js","./assets/Study-CV7BmQf9.css","./assets/Study-IfehW_RH.js","./assets/TagsField-BwVxjdc3.js","./assets/Verdict-D26DgYD7.js","./assets/backup-DznkXLIm.js","./assets/bank-8HE7-Smz.js","./assets/bb-face-btn-CZfKfqGt.json","./assets/bb-face-co-Dc2cvFdD.json","./assets/bb-face-hj-C-kkEch3.json","./assets/bb-face-utg-CBF2tn0d.json","./assets/bricolage-grotesque-latin-ext-wght-normal-BzvOKk0a.woff2","./assets/bricolage-grotesque-latin-wght-normal-CSj8YlpE.woff2","./assets/bricolage-grotesque-vietnamese-wght-normal-CP_kUC2S.woff2","./assets/btn-face-co-BLkE__rh.json","./assets/btn-face-utg-44Oxsv5B.json","./assets/chart-memory-CWsyypCG.js","./assets/clock-CAD6mnQ7.js","./assets/compute-eJElpuUt.js","./assets/compute.worker-C7LWEEjx.js","./assets/download-Bz4eHsKu.js","./assets/index-CzhgaM-q.css","./assets/index-lD4hRjlL.js","./assets/instrument-sans-latin-ext-wght-normal-B5bTHO_g.woff2","./assets/instrument-sans-latin-wght-normal-BbzFLZTg.woff2","./assets/lessons-Cop5xoRx.js","./assets/paths-F0n1kbV4.js","./assets/record-I2uXz8Ac.js","./assets/sb-contre-bb-BXiu15CE.json","./assets/sb-face-btn-CDaGwTNC.json","./assets/sb-face-co-D4Qscnku.json","./assets/scenarios-90PnAsha.js","./assets/solver-Cz1RvbCE.wasm","./assets/solver.worker-usNYNBtj.js","./assets/stats-C2DlWjbm.js","./assets/tete-a-tete-100-CVWLw6Eo.json","./assets/tete-a-tete-15-D7qhYaHT.json","./assets/tete-a-tete-150-BdE0C2B1.json","./assets/tete-a-tete-20-CAjtKmYt.json","./assets/tete-a-tete-200-BOMWKzZi.json","./assets/tete-a-tete-30-36qQvhyj.json","./assets/tete-a-tete-40-z14MNNCn.json","./assets/tete-a-tete-60-DaDhrklu.json","./assets/text-BtVh0Li-.js","./assets/titles-B7pFcO8x.js","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest"];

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
