# Holdem Solo

Application web locale et mono-joueur pour apprendre le Texas Hold'em No-Limit. Interface et documentation en français.

## Règles du projet

- **Aucun GitHub Actions sur ce dépôt** (plus de minutes). Ne créer aucun fichier dans `.github/workflows/`, ne configurer aucune CI, même si une étape ou un document le suggère. Seul déploiement permis, à la demande de l'utilisateur : `npm run deploy`, qui construit en local et pousse sur `gh-pages`. Toutes les vérifications passent par `npm run verify`, lancée en local.
- **Mono-joueur uniquement** : pas d'adversaire humain, de classement public, de chat ni de fil social.
- **Aucune économie** : pas de solde, de monnaie, de récompense échangeable. Tapis et mises n'existent que dans la main en cours. `tests/unit/boundaries.test.ts` le contrôle.
- **Honnêteté des chiffres** : tout nombre affiché est étiqueté exact, estimation (échantillon + incertitude), heuristique ou solveur.

## Commandes

- `npm run dev` : serveur local
- `npm run verify` : lint, types, tests, build, budget de taille, tests de bout en bout
- `npm run verify:quick` : la même chose sans navigateur
- `npm run bench` : mesures de performance
- `npm run deploy` : publie le site construit en local sur GitHub Pages (branche `gh-pages`)
- `npx tsx scripts/compute-preflop-solver.ts [id…]` : recalcule les solutions préflop de `src/strategy/data/preflop/` (environ quatre heures pour toutes) ; `--verifier=16,120` refait seulement le contrôle
- `npm run solver:build` : recompile `src/workers/solver.wasm` après toute modification de `solver/src` (Rust)

## Architecture en bref

`src/domain` (règles, pur) ← `src/strategy` (ranges, équité, bots, revue, pur) ← `src/training` (cote, répétition espacée, générateurs, pur) ← `src/content` (leçons, exercices) ← `src/storage`, `src/workers`, `src/ui`. ESLint interdit les imports à contresens, `Math.random` et `Date.now` dans les couches pures. Solveur : `solver/` (Rust), ADR 0008 et 0011. Détails : `docs/architecture/ARCHITECTURE.md`. État et prochaine action : `docs/plan/STATUS.md`.

- Montants : entiers en centièmes de grosse blinde (100 = 1 bb).
- Textes d'interface : `t('Texte français {n}', { n })`, le texte français est la clé de traduction.
