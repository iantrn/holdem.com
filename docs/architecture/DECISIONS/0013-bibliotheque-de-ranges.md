# 0013. Bibliothèque de ranges calculée d'avance

**Contexte.** La section des ranges s'ouvrait vide : il fallait peindre. Les tables préflop de l'ADR 0011 couvraient peu de situations, sans EV, sans exploitabilité mesurée, et avec une valeur des flops fausse. L'utilisateur veut une bibliothèque remplie, parcourue sans attendre, comme dans un solveur commercial.

**Décision.** Un second solveur préflop, en natif, calcule environ 150 tables. Chaque table est un arbre entier de décisions, avec fréquence et EV de chaque action pour les 169 mains. L'écran ne calcule rien avant le flop : il lit.

## Calcul

- `solver/src/vector.rs` : à chaque passage, les 169 mains de chaque place parcourent tout l'arbre (DCFR). Pas de tirage au sort, donc pas de bruit, et l'exploitabilité se mesure.
- `solver/src/leaves.rs` : un coup qui va au flop à deux vaut ce que notre solveur d'après flop trouve sur de vrais flops, avec les ranges de cette ligne. La plupart des flops sont résolus sur peu de cartes, un sur douze sur beaucoup plus ; l'écart entre les deux corrige les autres.
- `solver/src/library.rs` : vingt passes, où les ranges donnent la valeur des flops et inversement. Deux calculs indépendants, puis une mesure finale sur des flops neufs.
- Une fin à trois joueurs et plus garde une valeur estimée, tirée de `realization.rs`. L'écran donne la part des coups concernés.

Critères de qualité, essais écartés et mesures : [docs/nuit/RANGES.md](../../nuit/RANGES.md).

## Fichiers

`public/tables/ranges/index.json` liste les tables et leurs contrôles. Chaque table est coupée en morceaux : un pour les décisions d'avant toute relance, puis un par premier relanceur. Ouvrir une position charge un morceau, de quelques Ko à quelques centaines de Ko. Les fichiers restent hors du cache de première visite ; un morceau lu est gardé pour la suite, hors ligne compris.

Format « HRL1 » : par décision, la place, la stabilité, la part estimée, la probabilité d'arriver, les actions et la décision suivante ; puis une fréquence (pas de 0,5 %) et un gain (pas de 0,01 bb) par main et par action. Lecture : `src/strategy/range-library.ts`.

## Écran

Tout l'état tient dans l'adresse : format, joueurs, tapis, ligne, tableau, affichage. Le retour du navigateur défait donc un geste, et une décision se partage ou se retrouve. Au flop, l'écran passe au solveur de table avec les ranges d'arrivée de la bibliothèque.

## Limites acceptées

- Les cartes des joueurs couchés ne changent pas celles des autres. À neuf joueurs, la somme des gains de toutes les places s'écarte de zéro d'environ 0,01 bb par place.
- Une taille par relance, un seul suiveur en plus de la grosse blinde.
- Au-delà de deux joueurs, un équilibre ne garantit rien à celui qui le joue seul : l'écart mesuré vaut contre des adversaires qui suivent la table.

**Conséquence.** Le plafond de 100 Mo du projet disparaît. Restent les limites de GitHub, contrôlées au build : 100 Mo par fichier, 1 Go pour le site.
