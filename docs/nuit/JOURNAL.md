# Journal de la session de nuit

Branche `nuit`, partie de `puzzles`. Pour reprendre : lire « En cours », puis lancer la commande indiquée.

## En cours

Objectif 1, étape 3 : résolution dix fois plus longue d’un échantillon de flops, turns et rivières, pour régler les marges des notes. Ensuite : contrôles de 10 000 puzzles par scénario, puis nouveaux flops.

Reprendre : `cargo run --release --manifest-path solver/Cargo.toml --bin puzzles -- controler --scenario probe`

## Fait

| Étape | Résultat | Commande |
|---|---|---|
| Règles contre une référence écrite à part, 60 000 coups de 2 à 9 joueurs | Aucun écart : parole, montants permis, tapis incomplets, pots annexes, jetons impairs | `cargo test --release --test attaque` dans `solver/` |
| Commission recomptée, 60 000 coups | Aucun écart | la même |
| ICM contre l'énumération de tous les ordres d'arrivée, 4 000 tables | Aucun écart | la même |
| Prix et primes retrouvés après 30 000 coups de tournoi | Aucun écart | la même |
| Gains de 314 puzzles de turn et de rivière recomptés main par main | Pire écart 0,0007 % du pot | `puzzles recompter --graines 40` |
| Moteur TypeScript contre moteur Rust, 5 000 coups de 2 à 6 joueurs, et chaque puzzle rejoué comme une main légale | Aucun écart | `npx vitest run tests/unit/attaque.test.ts` |
| Objectif 2 : décisions enregistrées, points faibles, « Mes faiblesses », progression, export et import | Tests unitaires et de bout en bout écrits | `npx vitest run tests/unit/decisions.test.ts`, `npx playwright test faiblesses --trace off` |
| Formats iPad (portrait, paysage) et téléphone : cibles de 44 px, choix visibles sans défiler | Trois défauts corrigés : choix sous le bas de l’écran en paysage, « Indice » de 32 px, navigation de 36 px | `npx playwright test ipad --trace off` |
