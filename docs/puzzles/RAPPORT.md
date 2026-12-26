# Mode Puzzles : rapport

Écran : « Puzzles » (`#/puzzles`). Les choix sont expliqués dans [DECISIONS.md](DECISIONS.md), toutes les mesures sont dans [BASELINE.md](../solver/BASELINE.md#mesures-des-puzzles). 25 et 26 décembre 2026, Xeon 2,1 GHz à 4 cœurs, sans affichage. Aucun vrai téléphone, ni Safari, n'a été essayé. Points faibles et mains contre le solveur : [rapport de la nuit](../nuit/RAPPORT.md).

## Ce qui marche

- **Trois types**, au choix à tout moment : préflop, postflop, mélangé.
- **Quatre modes** : classique avec une cote Glicko par côté, série de 3 ou 5 minutes arrêtée à la troisième erreur, puzzle du jour, entraînement par thème.
- **Correction** : note, fréquence et EV de chaque action, range adverse en 13×13, équité requise, défense minimale, cartes bloquées, idée du coup. Après une erreur, la main continue sur la ligne solution.
- **Aussi** : indice, erreurs à rejouer, bilan, historique du coup, clavier, hors ligne, export et import.
- **Aucune banque** : le navigateur fabrique chaque puzzle à partir d'une graine.

## Comment un puzzle est fabriqué

Un puzzle est un scénario, une graine et un numéro de version. Rien d'autre n'est gardé : la même graine redonne le même texte sur tous les appareils.

1. **Tirage** (`solver/src/puzzle/scene.rs`) : la graine choisit la table, la ligne préflop, les cartes et les mises. Tout ce qui se joue avant la question suit les fréquences calculées, pour que la main du joueur soit une main qui arrive vraiment là.
2. **Solution** : avant le flop et au flop, elle se lit dans une table. À la turn et à la rivière, elle se calcule dans le navigateur, en un nombre d'itérations fixé d'avance, jamais selon l'horloge : 60 à 160 à la turn, 200 à 2 000 à la rivière.
3. **Tri** (`grade.rs`, `post.rs`) : un calcul à plus de 0,5 % du pot de l'équilibre, une ligne trop rare, une main sans enjeu ou une note qui pourrait changer font tout recommencer, 24 fois au plus.
4. **Contrôle** : l'application relit le texte avec son propre moteur de règles, écrit à part en TypeScript, et refuse toute action illégale.

Le générateur est en Rust. Il sert en natif pour les tables et les contrôles, et en WebAssembly dans trois workers : lecture des tables, calculs longs, main en cours. La main en cours passe toujours devant.

## Ce qui l'a rendu rapide

| Changement | Effet mesuré |
|---|---|
| Équité d'une seule main dans la correction, au lieu de toute la range | un puzzle de flop : 56 à 93 ms, puis 3 à 7 (WebAssembly, Node) |
| Tampons réutilisés d'une itération à l'autre | turn : 258 ms au lieu de 463 en natif ; 582 au lieu de 645 dans Chromium |
| Réserve de 6 puzzles préflop, 8 flops et 6 calculs longs, remplie pendant que le joueur réfléchit | les 100 ms tiennent même en enchaînant sans réfléchir |
| « Revoir » et « Mes erreurs » lisent par un worker libre, erreur suivante préparée d'avance | jusqu'à 3,3 s d'attente en moins |

Essayé puis retiré, faute de gain : autres exposants de DCFR, CFR+ prédictif. Détail : [BASELINE](../solver/BASELINE.md#ce-qui-a-été-essayé).

## Temps, avant et après optimisation

Médiane / 99e centile sur 100 puzzles, dans le site construit.

| Mesure | Limite | Chromium, avant | Chromium | Firefox | WebKit |
|---|---|---|---|---|---|
| Puzzle préflop prêt | 100 ms | 9,8 / 19 ms | 13 / 18 ms | 12 / 19 ms | 33 / 48 ms |
| Puzzle postflop, depuis la réserve | 100 ms | 8,9 / 20 ms | 10 / 23 ms | 13 / 33 ms | 41 / 62 ms |
| Changer de type 100 fois sans pause | 100 ms | 17 / 156 ms | 14 / 31 ms | 21 / 42 ms | 43 / 60 ms |
| Postflop enchaîné sans réfléchir | 100 ms | 34 / 143 ms | 9,2 / 19 ms | 16 / 33 ms | 23 / 57 ms |
| Revoir un puzzle lu dans une table | 100 ms | non mesuré | 16 / 44 ms | 24 / 69 ms | 24 / 52 ms |
| Revoir un puzzle de turn | aucune | non mesuré | 579 / 4481 ms | 831 / 7241 ms | 662 / 5887 ms |
| Rivière, au plus d'itérations | 1 s | non mesuré | 56 / 68 ms | 100 / 133 ms | 68 / 99 ms |
| Une image pendant les calculs | 50 ms | 17 / 17 ms | 17 / 17 ms | 17 / 18 ms | 16 / 17 ms |
| Premier lancement, rien en cache | aucune | 417 / 598 ms | 492 / 497 ms | 571 / 674 ms | 697 / 816 ms |

**La porte de sortie est passée dans les trois navigateurs**, mesures refaites le 26 décembre sur l'interface finale. Mémoire de la page dans Chromium : 285 Mo au plus sur trois passages, pour 512 permis.

Revoir un puzzle précis n'a pas de réserve : lu dans une table, il s'affiche sous les 100 ms ; à la turn, il se calcule de nouveau, jusqu'à 7 secondes au pire.

Quand la réserve de turns et de rivières se vide, un puzzle de flop prend la place : enchaîner sans réfléchir donne donc surtout des flops.

## Scénarios

Les 21 scénarios sont actifs, dont un hors classement, la rivière à trois joueurs. Au moins 10 000 puzzles pour chacun, fabriqués en natif avec la version 6 sur les tables à 50 flops : cartes, pot, tapis et tailles légaux, somme des fréquences, notes conformes aux règles. **Aucune faute.** Un puzzle sur dix est joué jusqu'au bout.

| Scénario | Rue | Graines | Puzzles | Tirages écartés | Loin de l'équilibre | Trop plate | Ligne improbable | Hors range | Doublons | Fautes | Calcul |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Ouvrir ou se coucher | Préflop | 10 000 | 10 000 | 0,0 % | 0 | 0 | 0 | 0 | 3 106 | 0 | < 1 min |
| Défendre une blinde | Préflop | 10 000 | 10 000 | 0,0 % | 0 | 0 | 0 | 0 | 2 394 | 0 | < 1 min |
| Répondre à une ouverture | Préflop | 10 000 | 10 000 | 0,0 % | 0 | 0 | 0 | 0 | 4 520 | 0 | < 1 min |
| Squeeze | Préflop | 10 000 | 10 000 | 0,0 % | 0 | 0 | 0 | 0 | 2 562 | 0 | < 1 min |
| Face à une sur-relance | Préflop | 10 000 | 10 000 | 0,0 % | 0 | 0 | 0 | 0 | 3 344 | 0 | < 1 min |
| Face à un 4-bet | Préflop | 10 000 | 10 000 | 0,0 % | 0 | 0 | 0 | 0 | 5 908 | 0 | < 1 min |
| Jouer un tapis court | Préflop | 10 000 | 10 000 | 0,0 % | 0 | 0 | 0 | 0 | 2 054 | 0 | < 1 min |
| Pression des places payées | Préflop | 10 000 | 10 000 | 0,0 % | 0 | 0 | 0 | 0 | 4 353 | 0 | < 1 min |
| Continuer au flop | Flop | 11 000 | 10 121 | 90,0 % | 415 | 90 540 | 0 | 0 | 8 529 | 0 | 4 min |
| Défendre au flop | Flop | 10 000 | 10 000 | 18,4 % | 65 | 1 109 | 1 086 | 0 | 2 129 | 0 | 2 min |
| Relancer après avoir dit parole | Flop | 10 000 | 10 000 | 52,5 % | 120 | 8 638 | 2 274 | 0 | 3 905 | 0 | 2 min |
| Face à une relance au flop | Flop | 10 000 | 10 000 | 42,8 % | 103 | 1 672 | 5 699 | 0 | 2 214 | 0 | 1 min |
| Miser encore à la turn | Turn | 10 500 | 10 495 | 16,4 % | 64 | 688 | 1 312 | 0 | 40 | 0 | 43 min |
| Tenir face à une deuxième mise | Turn | 10 500 | 10 498 | 16,1 % | 63 | 196 | 1 758 | 0 | 29 | 0 | 43 min |
| Semi-bluff | Turn | 15 500 | 10 242 | 76,9 % | 199 | 21 461 | 10 440 | 1 949 | 252 | 0 | 192 min |
| Prendre l’initiative à la turn | Turn | 10 500 | 10 390 | 69,7 % | 196 | 2 834 | 20 878 | 0 | 235 | 0 | 230 min |
| Miser pour être payé | Rivière | 17 000 | 10 246 | 79,8 % | 208 | 25 424 | 14 823 | 89 | 1 | 0 | 218 min |
| Bluffer à la rivière | Rivière | 15 000 | 10 243 | 75,7 % | 187 | 19 260 | 12 338 | 189 | 2 | 0 | 180 min |
| Attraper un bluff | Rivière | 11 000 | 10 025 | 57,5 % | 113 | 1 126 | 12 352 | 0 | 2 | 0 | 98 min |
| Choisir la taille | Rivière | 15 000 | 10 256 | 75,6 % | 189 | 11 821 | 13 523 | 6 232 | 3 | 0 | 212 min |
| Rivière à trois joueurs | Rivière | 10 000 | 10 000 | 0,0 % | 0 | 0 | 0 | 0 | 283 | 0 | < 1 min |

- **Tirages écartés** : une graine essaie jusqu'à 24 tirages. Quand tous sont écartés, elle ne donne rien et l'application passe à la suivante.
- **Loin de l'équilibre** : le calcul finit à plus de 0,5 % du pot de l'équilibre. **Trop plate** : pour aucune main, se tromper ne coûte assez, ou la bonne réponse n'est pas assez nette. **Ligne improbable** : un geste trop rare y mène. **Hors range** : aucune main du bon genre n'arrive là, par exemple aucun tirage pour un semi-bluff. Aucune table n'a manqué.
- **Doublons** : graines qui redonnent un puzzle déjà vu. Avant la turn, les puzzles viennent de tables, donc leur nombre est limité. « Continuer au flop » est le plus pauvre : environ 1 600 questions différentes sur 10 121, car la version 6 y écarte neuf tirages sur dix.
- **Calcul** : temps d'un cœur, en natif, estimé par le lot médian de 500 graines.

Avant le flop, le tri se fait à la fabrication des tables, d'où 0 % : 40 % des mains y sont gardées.

## Scénarios masqués

| Scénario | Cause |
|---|---|
| Flop et turn à 3 joueurs, tout ce qui suit le flop à 4 et plus | Aucun équilibre garanti, et l'erreur n'y est pas mesurable avec les moyens d'ici : [les trois causes](CONFORMITE.md#ce-qui-nest-pas-satisfait) |
| Bataille de blindes après le flop | 2,9 s par itération et par flop, contre 0,1 à 0,8 ailleurs : hors des quatre heures de calcul |
| Tête-à-tête à 100 bb avant le flop | Écart à l'équilibre au-dessus de la limite de 0,5 % |
| « Suivre » avant le flop, quand un flop reste à jouer et qu'aucune solution avec de vrais flops n'existe | Le modèle juge mal cet appel. L'action se lit dans la correction, « non notée », mais n'est pas proposée |
| Un flop sur 250 : 4♠ T♥ T♦, sur-relance du cutoff | Écart de 0,534 % du pot |
| Après le flop, décision où deux actions se valent, ou bonne réponse jouée moins d'une fois sur deux | Un calcul plus long peut abandonner l'une des deux : jamais posée depuis la version 6 |
| Rivières à trois joueurs dont l'écart dépasse 0,5 % du pot | 11 écartées sur 120 |
| Situations atteintes dans moins de 1 % des coups de leur rue | Trop peu calculées : la main s'arrête avant |

## Les réponses sont-elles justes ?

| Contrôle | Résultat |
|---|---|
| Turn et rivière résolues de nouveau, dix fois plus d'itérations, 3 250 puzzles sur des graines jamais vues | **Aucune des 8 380 notes ne change.** Le montant d'une perte affichée, lui, bouge : 0 à 0,2 % du pot en médiane, 3 à 5 % au 99e centile, 12 % au pire, sur des actions qui restent des erreurs |
| 20 flops déjà résolus en 1 000 itérations, relus avec les règles actuelles, 2 474 mains posables | Aucune note ne change |
| Cinq flops neufs, un par ligne, résolus de nouveau en 1 000 itérations, 769 mains posables | Aucune note ne change |
| Natif contre WebAssembly, les 236 000 graines de la qualification une par une | **Aucune différence** : même texte, cartes, actions, fréquences, EV et notes, ou même refus. Une graine sur dix est jouée jusqu'au bout |
| Ouvertures à 100 bb contre les chartes du dépôt, 145 mains | Aucun désaccord |
| Autres décisions préflop contre les solutions avec vrais flops, 220 mains | Un écart au-dessus de 2 %, de 0,15 bb |

Limite honnête : avant le flop, à trois joueurs et plus, ces réponses restent des approximations, et l'écran le dit. Après le flop, les marges ont été réglées sur des mains résolues deux fois ; le contrôle final porte sur des graines et des flops qui n'ont pas servi à ce réglage.

## Tables

| Fichier | Contenu | Poids chargé |
|---|---|---|
| `preflop.bin` | 549 décisions, 2 à 9 joueurs. 40 % des mains, 34 133 sur 85 923, sont assez sûres et disputées pour être posées | 0,52 Mo |
| `bouton-100.flops` | Bouton contre grosse blinde, 100 bb, 50 flops | 1,16 Mo |
| `bouton-30.flops` | Bouton contre grosse blinde, 30 bb, 50 flops | 1,26 Mo |
| `milieu-100.flops` | Milieu contre grosse blinde, 100 bb, 50 flops | 0,58 Mo |
| `bouton-relance-100.flops` | Pot sur-relancé face au bouton, 50 flops | 1,29 Mo |
| `cutoff-relance-100.flops` | Pot sur-relancé face au cutoff, 50 flops | 0,46 Mo |
| `trois.bin` | Rivière à trois joueurs, 109 rivières, hors classement | 0,56 Mo |

Total : 5,8 Mo. Avec celles du solveur, 64,4 Mo sur 100 permis. Module des puzzles : 106,5 Ko, 110 permis.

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

Mêmes puzzles en natif et en WebAssembly, 100 graines par scénario :

```bash
npm run puzzles:compare
```

Les mêmes, sur toutes les graines de la qualification. La seconde commande lit les lots écrits par la première ; compter une journée sur quatre cœurs :

```bash
cd solver && cargo run --release --bin puzzles -- controler --lots
```

```bash
npm run puzzles:compare -- --lots --fils 4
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
