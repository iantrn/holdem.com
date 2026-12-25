# Journal de la session de nuit

Branche `nuit`, partie de `puzzles`. Pour reprendre : lire « En cours », puis lancer la commande indiquée.

## En cours

<!-- suivi -->
**25/12 12:36 UTC.** Audit de la version 4 : « taille » (334 puzzles, 0 meilleur coup devenu erreur) et « semi-bluff » (394, 1) finis, la suite tourne. Kuhn et le jeu à trois tailles sont résolus par le calcul des puzzles. Rivières à trois joueurs : écart mesuré à 0,2 % du pot quand chaque main joue pour elle-même, table en calcul.

**Prochaine action** : brancher les rivières à trois dans l'application, en entraînement non classé, puis 10 000 graines par scénario et comparaison WebAssembly.
<!-- fin -->

### Suite prévue

1. Finir la nuit : audit de la version 4 sur des mains neuves (500 graines par scénario de turn et de rivière, dix fois plus d'itérations), puis cinq flops jamais contrôlés, puis 10 000 puzzles par scénario d'après flop.
2. Ensuite seulement, la phase finale décrite dans [PROMPT_FINAL.md](PROMPT_FINAL.md), phases A à F.

Reprendre, dans `solver/` :

```bash
cargo run --release --bin puzzles -- auditer --graines 500 --depuis 5000000 --fois 10
```

```bash
cargo run --release --bin puzzles -- controler --graines 10000 --scenario cbet
```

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
| Avant le flop, notes relues dans une stratégie apprise dix fois plus longtemps : cash 100 bb, tapis ou fold à 8 et 10 bb, Spin 15 et 25 bb | 1 662 mains, 0 meilleur coup devenu erreur, 1 note changée | `puzzles auditer --avant --id …` |
| Turn et rivière, 2 303 puzzles de la version 2 résolus de nouveau, dix fois plus d'itérations | 3 meilleurs coups devenus erreurs ; 8 fausses erreurs, d'où la version 3 (erreur à partir de 6 % du pot) | `puzzles auditer --graines 300` |
| Cinq flops jamais vus, résolus de nouveau en 1 000 itérations | Une mise à 12 % tombée à 0,01 %, d'où la version 4 (30 % quand plusieurs tailles s'offrent) | `puzzles auditer --flops 1 --rang 50` |
| 10 000 graines pour chacun des 20 scénarios, version 2 | 0 faute ; à refaire après le flop en version 4 | `puzzles controler` |
| Natif contre WebAssembly, 20 scénarios, 100 graines, version 2 | Identiques | `npm run puzzles:compare` |
| WebKit (ordinateur, iPad portrait et paysage, iPhone 15) et Firefox, version 2 | 128 tests sur 128 | `npm run e2e:navigateurs` |
