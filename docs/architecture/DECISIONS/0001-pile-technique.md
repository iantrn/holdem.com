# 0001. Pile technique

**Contexte.** Dépôt vide. Un seul utilisateur, données privées, pas de service externe.

**Décision.** Application statique TypeScript + React + Vite, IndexedDB via `idb`, Web Worker pour les calculs. Pas de serveur, pas de compte.

| Dépendance d'exécution | Raison | Licence |
|---|---|---|
| react, react-dom | Écrans interactifs nombreux | MIT |
| idb | IndexedDB avec promesses et types, environ 1 Ko | ISC |
| Bricolage Grotesque, Instrument Sans | Polices hébergées localement | OFL 1.1 |
| Lucide (`lucide-react`) | Icônes, importées une à une | ISC |

Écrits à la main plutôt qu'ajoutés : routeur par fragment d'URL, service worker, graphiques SVG. Chacun tient en moins de 100 lignes.

**Conséquences.** Hébergeable partout, y compris hors ligne. Pas de synchronisation entre appareils : l'export et l'import de fichier en tiennent lieu.

**Versions retenues.** TypeScript 6.0 : typescript-eslint refuse la version 7 (constaté le 2026-12-23). Playwright figé à 1.63.0 pour correspondre au Chromium préinstallé.
