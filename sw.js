/* global self, caches, fetch, Request, URL */
const CACHE = 'holdem-solo-0337beef5a86';
const FILES = ["./","./assets/AdvicePanel-B5VduxxG.js","./assets/AdvicePanel-CVIvV-Of.css","./assets/Analyze-BH1hCPid.js","./assets/Analyze-BpsvS8Z2.css","./assets/CardField-BnOB6RPz.css","./assets/CardField-D18Ow3Yi.js","./assets/ConfirmButton-DDFojOMk.js","./assets/Decisions-BEBTOALt.js","./assets/Exercises-7LABu_Wq.js","./assets/Home-B2uELVM2.js","./assets/Learn-BifUq3l4.css","./assets/Learn-BlCPPKY8.js","./assets/Library-BxMxHKis.js","./assets/Library-DtNUpR_4.css","./assets/Play-CNTiJB4k.js","./assets/Play-CvUQhOL4.css","./assets/PokerTable-TfFk9KHZ.js","./assets/RangeGrid-7EZtFxFB.js","./assets/RangeGrid-B1EauXmS.css","./assets/Rate-CS1fY66o.css","./assets/Rate-D-RVnl0F.js","./assets/Settings-CRY97McL.js","./assets/Stats-BE7y4Set.js","./assets/Study-BXkO0uK7.css","./assets/Study-Cm_xgEmK.js","./assets/TagsField-DOh0JuRh.js","./assets/Verdict-DYXu2HtF.js","./assets/backup-DG6n9KSN.js","./assets/bank-CGNi5Tzi.js","./assets/bricolage-grotesque-latin-ext-wght-normal-BzvOKk0a.woff2","./assets/bricolage-grotesque-latin-wght-normal-CSj8YlpE.woff2","./assets/bricolage-grotesque-vietnamese-wght-normal-CP_kUC2S.woff2","./assets/chart-memory-u12y25uW.js","./assets/clock-CE0Fknp4.js","./assets/compute-eJElpuUt.js","./assets/compute.worker-C7LWEEjx.js","./assets/download-Bz4eHsKu.js","./assets/index-CxeoRmAU.js","./assets/index-CzhgaM-q.css","./assets/instrument-sans-latin-ext-wght-normal-B5bTHO_g.woff2","./assets/instrument-sans-latin-wght-normal-BbzFLZTg.woff2","./assets/lessons-Cop5xoRx.js","./assets/paths-Bifx11G8.js","./assets/record-DWvF5-JQ.js","./assets/scenarios-90PnAsha.js","./assets/solver-CLsqrD-E.wasm","./assets/solver.worker-BEB3bTV0.js","./assets/stats-DOpldzRy.js","./assets/text-Bz3NhRGR.js","./assets/titles-B7pFcO8x.js","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./manifest.webmanifest"];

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
