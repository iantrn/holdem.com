# Mode Puzzles : rapport

Écran : « Puzzles » (`#/puzzles`). Les choix sont expliqués dans [DECISIONS.md](DECISIONS.md), toutes les mesures sont dans [BASELINE.md](../solver/BASELINE.md#mesures-des-puzzles). 25 décembre 2026, Xeon 2,1 GHz à 4 cœurs, sans affichage. Aucun vrai téléphone, ni Safari, n'a été essayé. Points faibles et mains contre le solveur : [rapport de la nuit](../nuit/RAPPORT.md).

## Ce qui marche

- **Trois types**, au choix à tout moment : préflop, postflop, mélangé.
- **Quatre modes** : classique avec une cote Glicko par côté, série de 3 ou 5 minutes arrêtée à la troisième erreur, puzzle du jour, entraînement par thème.
- **Correction** : note, fréquence et EV de chaque action, range adverse en 13×13, équité requise, défense minimale, cartes bloquées, idée du coup. Après une erreur, la main continue sur la ligne solution.
- **Aussi** : indice, erreurs à rejouer, bilan, historique du coup, clavier, hors ligne, export et import.
- **Aucune banque** : le navigateur fabrique chaque puzzle à partir d'une graine.

## Temps, avant et après optimisation

Médiane / 99e centile sur 100 puzzles, dans le site construit.

| Mesure | Limite | Chromium, avant | Chromium | Firefox | WebKit |
|---|---|---|---|---|---|
| Puzzle préflop prêt | 100 ms | 9,8 / 19 ms | 11 / 18 ms | 10 / 19 ms | 32 / 51 ms |
| Puzzle postflop, depuis la réserve | 100 ms | 8,9 / 20 ms | 11 / 20 ms | 11 / 21 ms | 40 / 56 ms |
| Changer de type 100 fois sans pause | 100 ms | 17 / 156 ms | 14 / 32 ms | 19 / 43 ms | 41 / 59 ms |
| Postflop enchaîné sans réfléchir | 100 ms | 34 / 143 ms | 9,2 / 17 ms | 13 / 31 ms | 22 / 61 ms |
| Rivière, au plus d'itérations | 1 s | non mesuré | 71 / 117 ms | 80 / 90 ms | 67 / 74 ms |
| Une image pendant les calculs | 50 ms | 17 / 17 ms | 17 / 17 ms | 17 / 18 ms | 16 / 17 ms |
| Premier lancement, rien en cache | aucune | 417 / 598 ms | 454 / 495 ms | 536 / 624 ms | 659 / 730 ms |

**La porte de sortie est passée dans les trois navigateurs.** Mémoire de la page dans Chromium : 249 Mo au plus, pour 512 permis.

Quand la réserve de turns et de rivières se vide, un puzzle de flop prend la place : enchaîner sans réfléchir donne donc surtout des flops.

## Scénarios

@@SCENES@@

## Scénarios masqués

| Scénario | Cause |
|---|---|
| Postflop à 3 joueurs et plus | Aucune solution garantie n'existe |
| Bataille de blindes après le flop | 2,9 s par itération et par flop, contre 0,1 à 0,8 ailleurs : hors des quatre heures de calcul |
| Tête-à-tête à 100 bb avant le flop | Écart à l'équilibre au-dessus de la limite de 0,5 % |
| « Suivre » avant le flop, quand un flop reste à jouer et qu'aucune solution avec de vrais flops n'existe | Le modèle juge mal cet appel. L'action se lit dans la correction, « non notée », mais n'est pas proposée |
| Un flop sur 250 : 4♠ T♥ T♦, sur-relance du cutoff | Écart de 0,534 % du pot |
| Situations atteintes dans moins de 1 % des coups de leur rue | Trop peu calculées : la main s'arrête avant |

## Les réponses sont-elles justes ?

| Contrôle | Résultat |
|---|---|
| Turn et rivière résolues de nouveau, écart visé de 0,02 % du pot, 1 537 puzzles | Une note change dans 11. Pire perte d'une action donnée pour bonne : 2,1 % du pot |
| Un flop par ligne résolu de nouveau, écart trois à cinq fois plus petit, toutes les mains posables | Une note change pour 0 à 8,5 % du poids des mains selon la situation. Pire perte d'une action donnée pour bonne : 1,4 % du pot, 1 % des coups et plus |
| Ouvertures à 100 bb contre les chartes du dépôt, 145 mains | Aucun désaccord |
| Autres décisions préflop contre les solutions avec vrais flops, 220 mains | Un écart au-dessus de 2 %, de 0,15 bb |

Limite honnête : avant le flop, à trois joueurs et plus, ces réponses restent des approximations, et l'écran le dit. Les marges ont été réglées sur les mains mêmes qui servent à les contrôler.

## Tables

| Fichier | Contenu | Poids chargé |
|---|---|---|
| `preflop.bin` | 549 décisions, 2 à 9 joueurs. 40 % des mains, 34 133 sur 85 923, sont assez sûres et disputées pour être posées | 0,52 Mo |
| `bouton-100.flops` | Bouton contre grosse blinde, 100 bb, 50 flops | 1,16 Mo |
| `bouton-30.flops` | Bouton contre grosse blinde, 30 bb, 50 flops | 1,26 Mo |
| `milieu-100.flops` | Milieu contre grosse blinde, 100 bb, 50 flops | 0,58 Mo |
| `bouton-relance-100.flops` | Pot sur-relancé face au bouton, 50 flops | 1,29 Mo |
| `cutoff-relance-100.flops` | Pot sur-relancé face au cutoff, 50 flops | 0,46 Mo |

Total : 5,3 Mo. Avec celles du solveur, 63,8 Mo sur 100 permis. Module des puzzles : 100,5 Ko, 110 permis.

**Calcul** : 1 h 45 pour les 125 premiers flops, une demi-heure pour l'avant-flop, et environ 1 h 15 d'essais écartés, soit 3 h 30 sur les quatre heures permises. Les 125 flops suivants ont pris moins de trois heures la nuit d'après, sur les six permises pour eux. Les contrôles ci-dessus ne sont pas comptés. Un calcul interrompu reprend où il en était.

## Tout vérifier

Tout, sauf les longs contrôles (cinq minutes environ) :

```bash
npm run verify
```

Tests du générateur, dont Kuhn, les bluffs B/(P+2B) et la défense P/(P+B) :

```bash
npm run solver:test
```

10 000 graines par scénario, moins d'une minute avant le flop, dix à quarante minutes par scénario de turn et de rivière :

```bash
cd solver && cargo run --release --bin puzzles -- controler --graines 10000
```

Mêmes puzzles en natif et en WebAssembly :

```bash
npm run puzzles:compare
```

Délais dans le navigateur, puis calculs de base :

```bash
npm run bench:puzzles
```

```bash
npm run bench:puzzles -- --noyau
```

Turns et rivières résolues de nouveau, dix fois plus longtemps :

```bash
cd solver && cargo run --release --bin puzzles -- auditer --graines 300 --fois 10
```

Quatre modes, en ligne et hors ligne, ordinateur et téléphone, sur le site construit :

```bash
npx vite build
```

```bash
npx playwright test puzzles --trace off
```

## Défaut trouvé, pas corrigé ailleurs

La calibration de l'écran « Solveur de table », déjà publiée, favorise les mains avec un 4, un 8 ou un roi. Les puzzles ont leur propre calibration, corrigée. Refaire ces tables dépasse les quatre heures permises ici : commandes dans [DECISIONS.md](DECISIONS.md#erreur-trouvée-dans-la-calibration-du-solveur).
