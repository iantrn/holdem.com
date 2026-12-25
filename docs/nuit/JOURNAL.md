# Journal de la session de nuit

Branche `nuit`, partie de `puzzles`. Pour reprendre : lire « En cours », puis lancer la commande indiquée.

## En cours

Objectif 1, étape 3, dernière passe : contrôles de 10 000 puzzles par scénario et nouvelles résolutions dix fois plus longues, sur les tables à 50 flops. Puis rapport et dernière validation.

Reprendre, dans `solver/` : `cargo run --release --bin puzzles -- controler --graines 10000 --scenario cbet` (et les autres scénarios après le flop), puis `-- auditer --graines 300 --fois 10`, puis `-- auditer --avant --id duel-8t,spin-15,spin-25,mtt-10t,sng-10t,cash-100`.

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
| Objectif 3 : mains complètes contre le solveur, relecture, mains coûteuses | Tests unitaires et de bout en bout écrits | `npx vitest run tests/unit/duel.test.ts`, `npx playwright test duel --trace off` |
| Notes des puzzles : marges plus sûres, lignes éphémères écartées, version 2 | Chaque test échouait avant la correction | `cargo test --release --test puzzles`, `npx vitest run tests/unit/puzzles.test.ts` |
| Deux lignes que le solveur de table ne savait pas suivre, trouvées par la simulation | Corrigées | `npx vitest run tests/unit/study.test.ts` |
| Styles d'un écran qui en déplaçaient un autre, au point de perdre un clic | 11 écrans et formats sur 54 bougeaient, plus aucun | `npx playwright test styles --trace off` |
| 50 flops par situation au lieu de 25 | 125 flops de plus, écart de 0,40 % du pot au pire, 5,3 Mo de tables de puzzles | `puzzles flops`, `puzzles assembler`, `npm run puzzles:pack` |
| 100 000 mains simulées contre le solveur, 486 344 décisions du bot | Aucun écart : jetons, coups permis, fréquences | `npx tsx scripts/duel-simulation.ts` |
| Onglets des puzzles qui se chevauchaient sur téléphone | Corrigé, test ajouté | `npx playwright test ipad --trace off` |
