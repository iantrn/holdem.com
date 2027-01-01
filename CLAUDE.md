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
- `npm run solver:compare` : mêmes résultats en natif et en WebAssembly
- `cargo run --release --manifest-path solver/Cargo.toml --bin tables` : commandes qui calculent les tables préflop et flop, reprenables ; puis `npm run tables:pack` les écrit dans `public/tables/`
- `cargo run --release --manifest-path solver/Cargo.toml --bin ranges -- calculer` : calcule la bibliothèque de ranges, reprenable, une dizaine d'heures ; puis `npm run ranges:pack` l'écrit dans `public/tables/ranges/`
- `cargo run --release --bin valeurs -- exemples --graine N --tables N`, depuis `solver/` : exemples du réseau qui prédit la valeur d'un flop, reprenable ; puis `python3 apprentissage/valeurs.py` écrit `data/valeurs.bin`
- `npx tsx scripts/couverture-flops.ts 80 <noms déjà résolus>`, puis `--bin tables -- flop --liste target/flops.txt` depuis `solver/` : choisit et résout les flops qui couvrent le plus de coups de la bibliothèque ; les 60 publiés sont dans `solver/data/flops.txt`
- `npm run bench:table` : délais du solveur de table dans un navigateur (`-- --navigateur firefox`, `-- --bride`)
- `cargo run --release --manifest-path solver/Cargo.toml --bin puzzles` : commandes qui calculent et contrôlent les tables des puzzles ; `npx tsx scripts/puzzles-solveur.ts` avant `assembler` ; puis `npm run puzzles:pack`
- `npm run puzzles:compare` : mêmes puzzles en natif et en WebAssembly ; `npm run bench:puzzles` : délais dans un navigateur ; `npx tsx scripts/parcours-puzzles.ts` : tout le mode sur un site construit à neuf, quatre formats
- `npx tsx scripts/banc-heuristique.ts --graines=7000-7120` : écart entre les règles après le flop (`src/strategy/advice.ts`) et le solveur, environ sept minutes ; à relancer après toute modification de ces règles, sur des graines neuves ; puis `npx tsx scripts/banc-flops.ts`, neuf secondes à deux minutes, qui mesure sur des ranges entières et tranche
- `npm run e2e:navigateurs` : tests du solveur et des puzzles dans Firefox et WebKit

## Architecture en bref

`src/domain` (règles, pur) ← `src/strategy` (ranges, équité, bots, revue, pur) ← `src/training` (cote, répétition espacée, générateurs, pur) ← `src/content` (leçons, exercices) ← `src/storage`, `src/workers`, `src/ui`. ESLint interdit les imports à contresens, `Math.random` et `Date.now` dans les couches pures. Solveur : `solver/` (Rust), ADR 0008 et 0011 ; solveur de table, 2 à 9 joueurs : `docs/solver/DECISIONS.md`. Bibliothèque de ranges : ADR 0013, `docs/nuit/RANGES.md`. Puzzles : `docs/puzzles/DECISIONS.md`. Détails : `docs/architecture/ARCHITECTURE.md`. État et prochaine action : `docs/plan/STATUS.md`.

- Montants : entiers en centièmes de grosse blinde (100 = 1 bb).
- Textes d'interface : `t('Texte français {n}', { n })`, le texte français est la clé de traduction.
