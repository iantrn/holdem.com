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

## Prochaine étape

Écrire et contrôler `solver/src/vector.rs`.
