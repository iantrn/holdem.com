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
