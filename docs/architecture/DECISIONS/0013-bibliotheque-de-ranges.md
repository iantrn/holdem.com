# 0013. Bibliothèque de ranges calculée d'avance

**Contexte.** La section des ranges s'ouvrait vide : il fallait peindre. Les tables préflop de l'ADR 0011 couvraient peu de situations, sans EV, sans exploitabilité mesurée, et avec une valeur des flops fausse. L'utilisateur veut une bibliothèque remplie, parcourue sans attendre, comme dans un solveur commercial.

**Décision.** Un second solveur préflop, en natif, calcule environ 150 tables. Chaque table est un arbre entier de décisions, avec fréquence et EV de chaque action pour les 169 mains. L'écran ne calcule rien avant le flop : il lit.

## Calcul

- `solver/src/vector.rs` : à chaque passage, les 169 mains de chaque place parcourent tout l'arbre (DCFR). Pas de tirage au sort, donc pas de bruit, et l'exploitabilité se mesure.
- `solver/src/flop_value.rs` : un petit réseau prédit la valeur d'un coup qui va au flop à deux, d'après les deux ranges, les tapis, l'initiative et ce que vaut un jeton. Il apprend sur nos seules résolutions de flops (`bin/valeurs.rs`, puis `apprentissage/valeurs.py`) ; ses poids sont dans `solver/data/valeurs.bin`. Il ne sert qu'au calcul en natif, jamais dans l'application.
- `solver/src/leaves.rs` : dans chaque table, de vrais flops, résolus avec les ranges de chaque ligne, corrigent ensuite ce que le réseau manque.
- `solver/src/library.rs` : deux calculs indépendants, chacun avec son réseau et ses flops, puis un troisième qui part de leur moyenne et qu'on publie. Une mesure finale, sur des flops neufs, donne l'EV et l'exploitabilité.
- L'exploitabilité est encadrée : la meilleure réponse, cherchée sur un lot de flops, est notée sur ce lot (trop haut) puis sur un autre (trop bas). Le critère s'applique au milieu, l'écran donne les deux bornes.
- Si ce contrôle dépasse 0,02 bb, le calcul reprend et se fait contrôler sur des flops neufs, trois fois au plus. Au-delà, la table est publiée avec un avertissement.
- Les regrets accumulés au tout début, face à des ranges encore au hasard, sont effacés peu à peu ; sinon une ligne rare garde longtemps une mauvaise réponse.
- Primes : la moitié de l'inscription va aux primes et un joueur sur quatre reste. Une prime fixe vaut alors un quart du tapis moyen, une prime progressive un demi. Le tapis d'entrée est proposé jusqu'à 40 bb, contre 25 ailleurs.
- Une fin à trois joueurs et plus garde une valeur estimée, tirée de `realization.rs`. L'écran donne la part des coups concernés.

Les seuils ne bougent pas quand une table les dépasse : elle reste signalée. Un seul critère a une exception, les as couchés, là où se coucher est juste : plusieurs places payées, trois adversaires à tapis, aucune action meilleure. À 2 et 3 joueurs, beaucoup de mains ont deux actions de même valeur ; plus de flops ne rapproche pas les deux calculs, et ces tables gardent leur avertissement de stabilité.

Critères de qualité, essais écartés et mesures : [docs/nuit/RANGES.md](../../nuit/RANGES.md).

## Fichiers

`public/tables/ranges/index.json` liste les tables et leurs contrôles. Chaque table est coupée en morceaux : un pour les décisions d'avant toute relance, puis un par premier relanceur. Ouvrir une position charge un morceau, de quelques Ko à quelques centaines de Ko. Les fichiers restent hors du cache de première visite ; un morceau lu est gardé pour la suite, hors ligne compris.

Format « HRL1 » : par décision, la place, la stabilité, la part estimée, la probabilité d'arriver, les actions et la décision suivante ; puis une fréquence (pas de 0,5 %) et un gain (pas de 0,01 bb) par main et par action. Lecture : `src/strategy/range-library.ts`.

## Écran

Tout l'état tient dans l'adresse : format, joueurs, tapis, ligne, tableau, affichage. Le retour du navigateur défait donc un geste, et une décision se partage ou se retrouve. Au flop, l'écran passe au solveur de table avec les ranges d'arrivée de la bibliothèque.

## Limites acceptées

- Les cartes des joueurs couchés ne changent pas celles des autres. À neuf joueurs, la somme des gains de toutes les places s'écarte de zéro d'environ 0,01 bb par place.
- À quatre joueurs et plus à tapis, la part de chacun vient de ses équités contre chaque adversaire, pas d'un compte exact.
- Une taille par relance, un seul suiveur en plus de la grosse blinde.
- Au-delà de deux joueurs, un équilibre ne garantit rien à celui qui le joue seul : l'écart mesuré vaut contre des adversaires qui suivent la table.

**Conséquence.** Le plafond de 100 Mo du projet disparaît. Restent les limites de GitHub, contrôlées au build : 100 Mo par fichier, 1 Go pour le site.
