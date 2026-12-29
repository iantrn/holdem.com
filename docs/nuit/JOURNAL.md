# Journal

Demande en cours : refonte visuelle « le tapis vert » (27 décembre 2026), sur `nuit` seulement. Direction : [DIRECTION.md](../design/DIRECTION.md), décision : [ADR 0012](../architecture/DECISIONS/0012-tapis-vert.md). Aucun calcul, aucune note, aucune fonctionnalité ne change.

| Famille | État |
| --- | --- |
| Table de jeu et résultat d'une décision | faite |
| Navigation et accueil | faite |
| Exercices, puzzles, jouer | faite |
| Apprendre | faite |
| Étudier, solveurs, grille | faite |
| Analyser, bibliothèque | faite |
| Statistiques, paramètres, icône | faite |
| `npm run verify`, STATUS.md | faite : tout passe, 673 tests unitaires et 312 de bout en bout |

**29/12, après revue** : sept défauts de mise en page corrigés (barre du haut, tables étroites, grand texte, volets des exercices), tenus par `tests/e2e/largeurs.spec.ts`, qui échoue sur la version d'avant.

**Reprise** : prendre la première famille « à faire », lire DIRECTION.md, comparer les captures à 360 × 740 et 1440 × 900, lancer les tests touchés, committer, pousser sur `nuit`.

# Demande précédente : les douze idées

Demande : [PROMPT_FINAL.md](PROMPT_FINAL.md), réaliser les douze idées de [PROPOSITIONS.md](../plan/PROPOSITIONS.md). Branche `nuit`.

## État

<!-- suivi -->
**27/12 00:46 UTC.** Idée en cours : aucune, les douze sont traitées

**Prochaine action** : aucune ; fusionné dans `main` et publié le 27 décembre 2026

**Reprise** : `git status`, `git log --oneline -5`, puis cette page
<!-- fin -->

## Idées

Poids : JavaScript et CSS compressés, avant puis après. Départ : 318,8 Ko.

| Idée | État | Preuve | Poids |
|---|---|---|---|
| 3. Jouer en un geste | Livrée | Bouton visible sans défiler à 360 × 740, première main en un geste, réglages enregistrés inchangés : `npx playwright test jouer duel accessibilite robustesse mobile styles` (188 tests) | 318,8 → 319,2 Ko |
| 1. Un seul correcteur | Abandonnée, règle fixée d'avance | 8,3 % de notes sûres sur 683 décisions postflop, il en fallait 33 % : [mesure](DECISIONS.md) | inchangé |
| 5. Refaire ses erreurs de table | Abandonnée avec la 1 | N'admet que des notes sûres : voir la 1 | inchangé |
| 2. Séance du jour | Livrée | Composition testée (`daily.test.ts`), séance entière à 360 × 740, reprise et bilan (`seance.spec.ts`, 30 passages de suite) ; après trois puzzles, accueil et Statistiques les comptent | 319,2 → 325,9 Ko |
| 4. Passerelles leçon ↔ puzzle | Livrée, constat corrigé | Les 21 scénarios ont leur leçon, 19 leçons sur 25 ont leur puzzle (`content.test.ts`) ; aller et retour dans `puzzles.spec.ts` | 325,9 → 326,2 Ko |
| 6. Abréviations expliquées | Livrée | Aucun sigle avant sa leçon ni dans les questions de niveau 1 (`content.test.ts`) ; définition au doigt et au clavier (`sigles.spec.ts`) ; 219 tests de bout en bout passent | 326,2 → 327,7 Ko |
| 7. Exercices dans l'écran | Livrée | Table et toutes les réponses visibles à 360 × 740 pour chaque type de question, 30 passages de suite (`exercices.spec.ts`) ; page Exercices sous trois écrans, contre six | 327,7 → 327,9 Ko |
| 8. Un seul tableau de progrès | Livrée | Deux sources côte à côte, jamais additionnées (`faiblesses.spec.ts`) ; le Bilan y renvoie ; 50 tests de bout en bout concernés passent | 327,9 → 329,0 Ko |
| 9. Une porte pour les solveurs | Livrée, sans la baisse de poids supposée | Chaque situation atteint le bon solveur prérempli en deux gestes (`solveur.spec.ts`) ; anciennes adresses valides ; 67 tests des écrans d'étude passent | 329,0 → 329,5 Ko |
| 10. Choisir sa place | Livrée | Vingt mains de suite à la place choisie, sans main à coucher d'entrée (`jouer.spec.ts`, répété 3 fois ; `deal.test.ts`) ; main servie en 83 à 230 ms ; cible au doigt des sigles corrigée | 329,5 → 330,2 Ko |
| 11. Maîtrise par thème | Livrée | Aucun état sous vingt réponses différentes, tests exactement aux bornes de Wilson (`mastery.test.ts`), montée et chute à l'écran (`faiblesses.spec.ts`) | 330,2 → 330,8 Ko |
| 12. Banc d'essai du conseil | Livrée, trois règles gardées sur cinq | Conseils contraires de 21,0 à 17,9 % sur 1 255 décisions jamais vues, de 35,0 à 6,7 % face à une relance ; perte divisée par deux sur ranges entières (`scripts/banc-flops.ts`) ; 50 spots relus toujours justes | 330,8 → 330,9 Ko |

**Vérification finale**, 27 décembre 2026 : `npm run verify` au vert (309 tests de bout en bout dans Chromium, tests unitaires, solveur Rust, budgets). Firefox et WebKit non lancés : absents de cette machine.

# Journal de la session de nuit, close

Branche `nuit`, partie de `puzzles`. Phase finale close le 26 décembre 2026 : bilan dans [RAPPORT.md](RAPPORT.md).

## Fait

| Étape | Résultat | Commande |
|---|---|---|
| Règles contre une référence écrite à part, 60 000 coups de 2 à 9 joueurs | Aucun écart : parole, montants permis, tapis incomplets, pots annexes, jetons impairs | `cargo test --release --test attaque` dans `solver/` |
| Commission recomptée, 60 000 coups | Aucun écart | la même |
| ICM contre l'énumération de tous les ordres d'arrivée, 4 000 tables | Aucun écart | la même |
| Prix et primes retrouvés après 30 000 coups de tournoi | Aucun écart | la même |
| Gains de 314 puzzles de turn et de rivière recomptés main par main | Pire écart 0,0007 % du pot | `puzzles recompter --graines 40` |
| Moteur TypeScript contre moteur Rust, 5 000 coups de 2 à 6 joueurs, et chaque puzzle rejoué comme une main légale | Aucun écart | `npx vitest run attaque` |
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
| Turn et rivière, version 6, 3 250 puzzles sur des graines neuves, dix fois plus d'itérations | 8 380 notes, aucune ne change | `puzzles auditer --graines 500 --depuis 7000000` |
| 21 scénarios, version 6, par lots de 500 graines | 212 516 puzzles, au moins 10 000 par scénario, 0 faute | `puzzles controler --lots`, `puzzles bilan` |
| Natif contre WebAssembly, les mêmes 236 000 graines une par une, version 6 | Aucune différence | `npm run puzzles:compare -- --lots --fils 4` |
| Cinq flops neufs, version 6, un par ligne, 1 000 itérations | 769 mains posables, aucune note ne change | `puzzles auditer --flops 1 --rang 45` |
| Vérification finale : `verify`, Rust, délais, Firefox et WebKit | Au vert, après correction de deux tests qui dépendaient du hasard et de la barre des choix à 360 px | `npm run verify`, `npm run bench:puzzles`, `npm run e2e:navigateurs` |
| Comparaison par lots : un verdict d'une version antérieure comptait comme fait | 12 lots de la version 6 étaient sautés ; la reprise compare maintenant les versions, et ces lots sont refaits | `npx tsx scripts/compare-puzzles.ts --lots --fils 4` |
| Écran de résultat, deuxième passe : un seul bouton, fin du coup et cotes dans « Détails », menu complet en fin de main | 145 tests concernés sur 145, six captures ouvertes | `npx playwright test puzzles duel jouer ipad faiblesses accessibilite --trace off` |
| Vérification de clôture sur l'interface finale (code de l'application : commit `0ce5b5e`) | 644 tests unitaires, 285 de bout en bout dans Chromium, 138 dans Firefox et WebKit, délais sous leurs limites dans les trois navigateurs | `npm run verify`, `npm run e2e:navigateurs`, `npm run bench:puzzles` |
| Clone neuf depuis GitHub | `npm ci`, modules WebAssembly recompilés à l'identique, `verify:quick` au vert, site construit identique fichier par fichier | `git clone`, `npm run solver:build`, `npm run verify:quick` |
