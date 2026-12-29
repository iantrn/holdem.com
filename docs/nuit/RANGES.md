# Bibliothèque de ranges

Demande du 29 décembre 2026 : la section des ranges doit offrir une bibliothèque déjà remplie, comme un solveur commercial, sans rien peindre ni attendre. Branche `nuit` seulement, jamais `main`. Aucune question à poser : trancher, noter ici, continuer.

**Reprise** : lire cette page, `git status`, `git log --oneline -5`, puis « Prochaine étape ». Une tâche planifiée (`trig_011PD1739w2RHDit8dRkLrZW`, « Reprise bibliothèque de ranges », toutes les trois heures) relance ce travail ; la supprimer à la fin.

## Rappel de la demande

- Données d'abord : audit des tables préflop, critères de qualité mesurables fixés avant de recalculer, tous les formats (cash, tournoi, sit and go, spin, primes), profondeurs courantes, 2 à 9 joueurs, open, call, limp, 3-bet, 4-bet, tapis ; puis le plus possible de situations de flop. Une situation non fiable est signalée à l'écran. Aucune range inventée, lissée à la main ou recopiée.
- Écran : format, tapis, joueurs ; ligne construite position par position ; retour en un geste ; grille 13×13 avec fréquences mixtes ; totaux par action en fréquence et combinaisons ; détail d'une main avec EV ; affichage stratégie, EV ou range d'arrivée ; flop pour les situations couvertes, sinon calcul en direct ; « Mes ranges » garde sa place, avec copie et comparaison ; utilisable au pouce à 360 × 740.
- Contraintes : plus de plafond de 100 Mo ; 100 Mo par fichier, 1 Go pour le site ; tables chargées à la demande ; autres budgets inchangés ; pas de service payant ni de GitHub Actions ; ne rien casser ailleurs.
- Fini quand : chaque format ouvre une range à chaque position ; chaque table respecte les critères ou est signalée ; `npm run verify` vert avec tests de navigation et de lecture ; captures regardées ; rapport final sur cette page.

## Plan

1. Nouveau calcul préflop « par vecteurs » (`solver/src/vector.rs`) : les 169 mains de chaque place à chaque passage, sans tirage au sort. Il rend des EV pour chaque action et mesure l'exploitabilité dans son modèle.
2. Valeur des flops à deux : résolue avec notre solveur sur de vrais flops, avec les ranges de la ligne, au lieu d'une correction générale.
3. Critères, calcul de toutes les tables, fichiers, budgets.
4. Écran, tests, captures.
5. Couverture des flops, en tâche de fond.
6. Rapport final, `npm run verify`, suppression de la tâche planifiée.

## Audit des tables d'avant

Tables `preflop-*.tab` publiées, calculées le 24 décembre par échantillonnage (`ring.rs`) :

- 18 tables : cash 9 joueurs à 40, 100 et 200 bb ; tournoi 9 joueurs de 10 à 100 bb ; sit and go 9 joueurs à 10, 15 et 25 bb ; spin 3 joueurs à 10, 15 et 25 bb ; primes 9 joueurs à 20 et 40 bb. Deux joueurs : 8 solutions à part, sans ante ni commission.
- Aucune EV, aucun nombre de visites, exploitabilité non mesurée.
- Valeur des flops fausse : 44, 88 et K8o surestimées ([erreur connue](../puzzles/DECISIONS.md)). La correction existe, les tables n'avaient pas été refaites.
- Entrer sans relancer : 9 à 17 % des mains en début de parole. C'est un artefact : le modèle ne joue pas le flop, donc il ignore l'avantage de la relance. Avec de vrais flops, cette part baisse à chaque passe.

Elles restent en place pour « Solveur de table ». La bibliothèque part de calculs neufs.

## Critères de qualité

Fixés avant le calcul. Une table hors critère est signalée sur l'écran, une décision aussi.

| Critère | Mesure | Seuil |
| --- | --- | --- |
| Exploitabilité dans le modèle | Gain d'une place qui répondrait parfaitement aux autres, la pire place | 0,02 bb par main |
| Stabilité | Deux calculs sur des flops différents : plus grand écart de fréquence d'une action, moyenne des décisions atteintes plus d'une fois sur 1 000 | 3 points pour la table, 8 pour une décision |
| As | Fréquence où AA se couche, décisions atteintes plus d'une fois sur 100 000, si les as y arrivent | 1 % |
| Ouverture | Part de mains jouées, place après place jusqu'au bouton | ne baisse jamais de plus d'un point |
| Valeur estimée | Part des coups qui finissent sur un flop non résolu (trois joueurs et plus, ou ligne rare) | 30 % pour une décision |
| Décision rare | Probabilité d'arriver là | une fois sur 100 000 |
| Équilibre des gains | Somme des gains de toutes les places, divisée par leur nombre, formats sans commission ni prix | 0,02 bb |
| EV | Présente pour chaque action et chaque main | toutes |

## Décisions

- **Un nouveau calcul, sans tirage au sort des mains** (`vector.rs`). L'ancien laissait du bruit et ne savait pas mesurer son écart. Celui-ci converge à moins de 0,002 bb en trois secondes à trois joueurs.
- **Flops à deux résolus ligne par ligne** (`leaves.rs`), avec les ranges de la ligne. C'est ce qui donne sa vraie valeur à l'initiative et à la position.
- **Vingt passes, regret gardé d'une passe à l'autre.** Première version : résoudre à fond, mesurer les flops, recommencer à neuf. Les ranges sautaient d'un extrême à l'autre (petite blinde qui limpe tous les as et relance tous les rois) et les gains des trois places ne s'annulaient plus : +0,29 bb. Écartée. Avec le regret gardé, la somme est à 0,007 bb et les mains se mélangent.
- **Chaque table est calculée deux fois**, avec des flops différents ; la moyenne des deux est publiée et leur écart mesure la stabilité. L'EV et l'exploitabilité viennent d'une troisième mesure, sur des flops neufs. L'exploitabilité affichée comprend donc le bruit de cette mesure : elle est plutôt surestimée.
- **Peu de cartes à venir faussent la valeur** : 5 turns et 2 rivières donnent 6,0 % du pot d'avantage à la position, 20 turns et 10 rivières 8,5 %. Un flop sur quatorze est résolu aussi en fin, et la différence corrige les autres.
- **Entrer sans relancer : petite blinde, et bouton à deux ou trois joueurs.** Ailleurs, la valeur d'un pot limpé à plusieurs reste une estimation, et elle pousse à trop limper. Essai à six joueurs, sit and go à 15 bb : le premier à parler limpe 11 % des mains et n'en relance que 4 %. Écarté.
- **Tapis à trois** : deux adversaires se prennent aussi des cartes l'un à l'autre. Sans en tenir compte, les trois parts ne faisaient que 93 à 97 % du pot. Corrigé avec le compte exact des paires de mains.
- **Deux joueurs avec la même main** : la table des équités à trois ne tirait qu'une main par type, donc AK contre AK contre QQ n'était jamais mesuré et comptait pour zéro. Trouvé le 29 décembre au soir par le contrôle des as ; table d'équités refaite, toutes les ranges recalculées.
- **Mesures des lignes semblables mises en commun.** Chaque ligne n'est mesurée que sur quelques dizaines de flops. L'ancien lissage, main par main dans la même ligne, faisait pire que la mesure brute : 4,9 % du pot d'erreur contre 3,8 %, vérifié sur 6 000 autres flops (cash, neuf joueurs, 100 bb). Rapprocher aussi les lignes de même position, même initiative, profondeur et largeur de ranges voisines donne 2,3 %, comme quatre fois plus de flops. Outil : `solver/examples/bruit.rs`.
- **Un seul suiveur**, plus la grosse blinde. Suivre une relance derrière un suiveur, ou suivre une sur-relance sans avoir misé, n'est pas proposé.
- **De 4 à 8 joueurs en cash et en tournoi : table de neuf, premières places couchées.** Sans prix ni prime, c'est le même coup. En sit and go et avec primes, le nombre de joueurs change la valeur des jetons : tables à part.
- **EV comptée par rapport à abandonner le coup** : se coucher vaut toujours 0.

## Prochaine étape

Calculer toutes les tables : `cargo run --release --manifest-path solver/Cargo.toml --bin ranges -- calculer`, reprenable. Fichiers dans `solver/target/bibliotheque`.
