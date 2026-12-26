# Mesures du solveur de table

24 décembre 2026. Machine : Xeon 2,1 GHz, 4 cœurs, 15 Go, sans affichage. Site construit, servi en local.

**Temps** : du changement de situation à la première image qui montre la réponse, calcul, lecture et affichage compris. Le calcul s'arrête à 700 ms. Chaque question est nouvelle, avec d'autres cartes. 40 questions par ligne : à ce nombre, le p99 est la pire mesure. Le téléchargement des tables n'est pas compté ; « Premier chargement » le donne à part, sans temps de réseau.

**Écart** : exploitabilité dans le jeu calculé, qui est simplifié. Un petit jeu peut afficher un petit écart. Il ne se compare pas d'une ligne à l'autre.

## Chromium 159

`npm run bench:table`

| Spot | p50 | p99 | Pire image | Écart médian | Étiquettes | Premier chargement |
|---|---|---|---|---|---|---|
| Préflop à neuf | 23 ms | 42 ms | 42 ms | non mesuré | Approximation 40 | 330 ms |
| Flop à deux, table | 29 ms | 41 ms | 31 ms | 1,08 % du pot | Précalculé 40 | 10 ms |
| Flop à deux, sans table | 643 ms | 669 ms | 33 ms | 4,75 % du pot | Approximation 40 | 0 ms |
| Turn à deux | 664 ms | 713 ms | 28 ms | 2,30 % du pot | Approximation 40 | 8 ms |
| Rivière à deux | 419 ms | 597 ms | 28 ms | 0,07 % du pot | Résolu 40 | 10 ms |
| Flop à trois | 645 ms | 666 ms | 23 ms | non mesuré | Approximation sans garantie 40 | 0 ms |
| Turn à trois | 646 ms | 668 ms | 27 ms | non mesuré | Approximation sans garantie 40 | 0 ms |
| Flop à quatre | 115 ms | 185 ms | 28 ms | non mesuré | Heuristique 40 | 0 ms |

Mémoire de la page : 475 Mo au plus, solveur compris (budget 512 Mo).

## Firefox 159

`npm run bench:table -- --navigateur firefox`

| Spot | p50 | p99 | Pire image | Écart médian | Étiquettes | Premier chargement |
|---|---|---|---|---|---|---|
| Préflop à neuf | 20 ms | 35 ms | 35 ms | non mesuré | Approximation 40 | 192 ms |
| Flop à deux, table | 38 ms | 67 ms | 32 ms | 1,08 % du pot | Précalculé 40 | 21 ms |
| Flop à deux, sans table | 649 ms | 667 ms | 42 ms | 4,78 % du pot | Approximation 40 | 0 ms |
| Turn à deux | 670 ms | 706 ms | 56 ms | 2,91 % du pot | Approximation 40 | 16 ms |
| Rivière à deux | 467 ms | 585 ms | 46 ms | 0,07 % du pot | Résolu 40 | 18 ms |
| Flop à trois | 649 ms | 667 ms | 31 ms | non mesuré | Approximation sans garantie 40 | 0 ms |
| Turn à trois | 649 ms | 665 ms | 29 ms | non mesuré | Approximation sans garantie 40 | 0 ms |
| Flop à quatre | 120 ms | 187 ms | 45 ms | non mesuré | Heuristique 40 | 0 ms |

Mémoire non mesurée.

## WebKit 26.6

`npm run bench:table -- --navigateur webkit`

| Spot | p50 | p99 | Pire image | Écart médian | Étiquettes | Premier chargement |
|---|---|---|---|---|---|---|
| Préflop à neuf | 31 ms | 48 ms | 48 ms | non mesuré | Approximation 40 | 246 ms |
| Flop à deux, table | 44 ms | 90 ms | 66 ms | 1,08 % du pot | Précalculé 40 | 12 ms |
| Flop à deux, sans table | 652 ms | 683 ms | 84 ms | 4,85 % du pot | Approximation 40 | 0 ms |
| Turn à deux | 682 ms | 710 ms | 100 ms | 2,53 % du pot | Approximation 40 | 6 ms |
| Rivière à deux | 457 ms | 616 ms | 87 ms | 0,07 % du pot | Résolu 40 | 22 ms |
| Flop à trois | 654 ms | 675 ms | 37 ms | non mesuré | Approximation sans garantie 40 | 0 ms |
| Turn à trois | 656 ms | 669 ms | 39 ms | non mesuré | Approximation sans garantie 40 | 0 ms |
| Flop à quatre | 118 ms | 185 ms | 45 ms | non mesuré | Heuristique 40 | 0 ms |

Mémoire non mesurée. WebKit pour Linux n'est pas Safari : ni iPhone ni Mac n'ont été essayés.

## Chromium, processeur ralenti

`npm run bench:table -- --bride`. Ralentissement obtenu : 4,4 fois. **Ce n'est pas une mesure sur un vrai téléphone.**

| Spot | p50 | p99 | Pire image | Écart médian | Étiquettes | Premier chargement |
|---|---|---|---|---|---|---|
| Préflop à neuf | 68 ms | 131 ms | 97 ms | non mesuré | Approximation 40 | 1398 ms |
| Flop à deux, table | 84 ms | 153 ms | 119 ms | 1,08 % du pot | Précalculé 40 | 33 ms |
| Flop à deux, sans table | 659 ms | 697 ms | 48 ms | 4,92 % du pot | Approximation 40 | 0 ms |
| Turn à deux | 741 ms | 864 ms | 83 ms | 5,48 % du pot | Approximation 40 | 67 ms |
| Rivière à deux | 711 ms | 759 ms | 70 ms | 0,25 % du pot | Résolu 40 | 20 ms |
| Flop à trois | 676 ms | 707 ms | 50 ms | non mesuré | Approximation sans garantie 40 | 0 ms |
| Turn à trois | 676 ms | 725 ms | 63 ms | non mesuré | Approximation sans garantie 40 | 0 ms |
| Flop à quatre | 396 ms | 445 ms | 63 ms | non mesuré | Heuristique 40 | 0 ms |

Mémoire de la page : 392 Mo au plus.

## Chromium, un seul worker de calcul

`npm run bench:table -- --seul`. C'est la version mono-thread, celle d'un appareil à un cœur.

| Spot | p50 | p99 | Pire image | Écart médian | Étiquettes | Premier chargement |
|---|---|---|---|---|---|---|
| Préflop à neuf | 22 ms | 35 ms | 35 ms | non mesuré | Approximation 40 | 292 ms |
| Flop à deux, table | 27 ms | 46 ms | 30 ms | 1,08 % du pot | Précalculé 40 | 15 ms |
| Flop à deux, sans table | 646 ms | 663 ms | 24 ms | 3,76 % du pot | Approximation 40 | 0 ms |
| Turn à deux | 655 ms | 670 ms | 28 ms | 4,33 % du pot | Approximation 40 | 12 ms |
| Rivière à deux | 422 ms | 528 ms | 28 ms | 0,07 % du pot | Résolu 40 | 13 ms |
| Flop à trois | 647 ms | 661 ms | 25 ms | non mesuré | Approximation sans garantie 40 | 0 ms |
| Turn à trois | 646 ms | 666 ms | 26 ms | non mesuré | Approximation sans garantie 40 | 0 ms |
| Flop à quatre | 107 ms | 162 ms | 27 ms | non mesuré | Heuristique 40 | 0 ms |

Quatre workers ne donnent pas quatre fois mieux : au turn, l'écart médian passe de 4,33 à 2,30 %.

## Perte réelle des décisions

L'écart affiché mesure le jeu simplifié. La perte réelle se mesure autrement : les décisions du calcul simplifié sont imposées à un joueur dans un calcul avec toutes les cartes. Ces mesures sont natives, sur peu de tableaux, en part du pot et par joueur.

| Décisions | Réglage | Moyenne | Au pire | Commande, dans `solver/` |
|---|---|---|---|---|
| Table, bouton à 100 bb | 8 turns, 4 rivières, 60 tours | 0,50 % sur 2 flops | 0,62 % | `cargo run --release --bin tables -- flop --id bouton-100 --perte 3` |
| Table, bouton à 30 bb | idem | 1,04 % sur 3 flops | 1,21 % | `… --id bouton-30 --perte 3` |
| Table, pot sur-relancé | idem | 1,34 % sur 3 flops | 2,11 % | `… --id bouton-relance-100 --perte 3` |
| Flop en direct, appareil rapide | 8 turns, 3 rivières, 20 tours | 2,02 % | 2,26 % | `cargo run --release --example seconde -- 3 40 8 3 20` |
| Flop en direct, appareil lent | 3 turns, 2 rivières, 27 tours | 3,50 % | 4,29 % | `… -- 3 40 3 2 27` |
| Turn en direct | 24 rivières, 50 tours | 0,59 % | 0,70 % | `cargo run --release --example turn -- 6` |
| Turn en direct, appareil lent | 6 rivières, 25 tours | 2,66 % | 3,54 % | idem |

Avec 16 turns et 6 rivières, la perte des tables tomberait à 0,79 et 0,69 % dans les deux dernières situations, pour environ trois fois plus de calcul. Le cutoff et la bataille de blindes ne sont pas mesurés.

## Profilage

Turn de 700 ms, mono-thread, dans Node : 33 % du temps dans le passage des regrets à la stratégie, 27 % dans le parcours de la rivière, 6 % dans les probabilités de l'adversaire, 5 % dans le rangement des résultats.

- **Essai écarté** : réunir en une seule passe la lecture des regrets et leur somme. À travail égal, meilleur temps de 17,8 ms par tour contre 17,2 : aucun gain. Ces boucles sont déjà vectorielles.
- **Essai gardé** : choisir le jeu du flop selon la vitesse mesurée. Avant, un processeur ralenti commençait un jeu trop grand et s'arrêtait à 72 % d'écart. Il finit maintenant à 4,9 %.

# Mesures des puzzles

25 décembre 2026, avec 50 flops par ligne ; colonne « avant » du 24, avec 25. Même machine, site construit et servi en local. Au p99 de cinq mesures, c'est la pire.

## Porte de sortie

`npm run bench:puzzles`, puis `-- --navigateur firefox` et `-- --navigateur webkit`. Le temps va du clic à la première image qui montre le puzzle. 100 puzzles par ligne, 5 pour les démarrages. Médiane, puis p99.

| Mesure | Limite au p99 | Chromium 159, avant | Chromium 159 | Firefox 159 | WebKit 26.6 |
|---|---|---|---|---|---|
| Puzzle préflop, réponse en 2 s | 100 ms | 9,8 / 19 ms | 13 / 18 ms | 12 / 19 ms | 33 / 48 ms |
| Puzzle postflop, réponse en 2 s | 100 ms | 8,9 / 20 ms | 10 / 23 ms | 13 / 33 ms | 41 / 62 ms |
| Changer de type 100 fois sans pause | 100 ms | 17 / **156 ms** | 14 / 31 ms | 21 / 42 ms | 43 / 60 ms |
| Postflop enchaîné sans réfléchir | 100 ms | 34 / **143 ms** | 9,2 / 19 ms | 16 / 33 ms | 23 / 57 ms |
| Revoir un puzzle lu dans une table | 100 ms | non mesuré | 16 / 44 ms | 24 / 69 ms | 24 / 52 ms |
| Revoir un puzzle de turn | aucune | non mesuré | 579 / 4481 ms | 831 / 7241 ms | 662 / 5887 ms |
| Une image pendant les calculs | 50 ms | 17 / 17 ms | 17 / 17 ms | 17 / 18 ms | 16 / 17 ms |
| Premier puzzle, rien en cache | aucune | 417 / 598 ms | 492 / 497 ms | 571 / 674 ms | 697 / 816 ms |
| Premier puzzle, visite suivante | aucune | 376 / 492 ms | 368 / 409 ms | 485 / 541 ms | 477 / 566 ms |
| Mémoire de la page, solveur compris | 512 Mo | 222 Mo | 238 Mo | non mesurée | non mesurée |

« Avant » : tables finales et réserve agrandie, mais équité du flop pas encore optimisée. Sans réseau réel : les fichiers viennent de la machine même. Les autres colonnes ont été refaites le 26 décembre sur l'interface finale. Firefox et WebKit y sont plus lents que la veille, jusqu'à la relecture d'un puzzle de turn, dont le calcul n'a pas changé : la vitesse de la machine partagée varie donc d'un jour à l'autre.

## Calculs de base

`npm run bench:puzzles -- --noyau`. Un seul fil, dans la page. Médiane, puis p99.

| Calcul | Chromium, avant | Chromium | Firefox, avant | Firefox | WebKit, avant | WebKit |
|---|---|---|---|---|---|---|
| Évaluateur, 1 million de mains | 27 / 31 ms | 23 / 26 ms | 28 / 38 ms | 28 / 41 ms | 28 / 29 ms | 23 / 25 ms |
| Abattage range contre range, 1 000 fois | 5,5 / 7,1 ms | 4,5 / 5,6 ms | 9 / 11 ms | 6,0 / 7,0 ms | 6 / 9 ms | 4,0 / 7,0 ms |
| Rivière, 100 itérations | 3,9 / 4,3 ms | 3,0 / 3,5 ms | 4 / 5 ms | 4,0 / 5,0 ms | 4 / 5 ms | 4,0 / 4,0 ms |
| Rivière, 2 000 itérations, le plus permis | non mesuré | 56 / 68 ms | non mesuré | 100 / 133 ms | non mesuré | 68 / 99 ms |
| Turn, 60 itérations | 645 / 936 ms | 462 / 636 ms | 678 / 787 ms | 601 / 801 ms | 639 / 743 ms | 494 / 695 ms |
| Table préflop, lecture | non mesuré | 22 / 38 ms | non mesuré | 36 / 147 ms | non mesuré | 40 / 132 ms |
| Table de la rivière à trois joueurs, lecture | non mesuré | 26 / 45 ms | non mesuré | 34 / 54 ms | non mesuré | 32 / 39 ms |
| Tables de flops, lecture de chacune | non mesuré | 17 à 44 / 59 ms au plus | non mesuré | 24 à 55 / 86 ms au plus | non mesuré | 24 à 62 / 76 ms au plus |
| Mémoire du module, tables comprises | 9,2 Mo sans les tables | 27 Mo | 9,2 Mo sans les tables | 27 Mo | 9,2 Mo sans les tables | 27 Mo |

La rivière se résout donc en 0,14 s au pire, pour une limite d'une seconde.

## Ce qui a été essayé

| Changement | Mesure | Avant | Après | Sort |
|---|---|---|---|---|
| Équité d'une seule main dans la correction, au lieu de toute la range | un puzzle de flop, WebAssembly dans Node | 56 à 93 ms | 3 à 7 ms | Gardé, même valeur à 2 × 10⁻⁵ près (test) |
| Tampons réutilisés d'une itération à l'autre | turn, 60 itérations, natif sur un cœur, trois tableaux | 463, 344 et 460 ms | 258, 186 et 265 ms | Gardé, valeurs identiques |
| idem | rivière, 100 itérations, natif | 3,4 à 3,7 ms | 1,8 à 2,1 ms | Gardé |
| idem | turn, dans Chromium | 645 ms | 582 ms | Le gain natif ne se retrouve pas dans le navigateur |
| Réserve de 8 flops et de 6 puzzles longs, au lieu de 3 et 4 | voir la porte de sortie | | | Gardé, ne suffisait pas seul |
| Autres exposants de DCFR, CFR+ prédictif | écart après un même nombre d'itérations | | aucun gain | Retiré |

Profil avant l'équité d'une main (`valgrind --tool=callgrind`, 21 puzzles de c-bet) : 90 % du temps à classer et comparer les mains des 990 suites possibles.

Déjà en place avant ces mesures : SIMD128, tableaux de f32 contigus, abattage O(n), couleurs équivalentes réunies, une ou deux tailles de mise. Pas de calcul partagé entre fils : GitHub Pages n'envoie pas les en-têtes COOP et COEP. Trois workers indépendants le remplacent.
