# Journal de la session de nuit

Branche `nuit`, partie de `puzzles`. Pour reprendre : lire « En cours », puis lancer la commande indiquée.

## En cours

Objectif 1, étapes 2 et 3 : contrôles de 10 000 puzzles par scénario, contre-calculs, résolution dix fois plus longue.

Reprendre : `cargo run --release --manifest-path solver/Cargo.toml --bin puzzles -- controler --scenario probe`

## Fait

| Étape | Résultat | Commande |
|---|---|---|
| Règles contre une référence écrite à part, 60 000 coups de 2 à 9 joueurs | Aucun écart : parole, montants permis, tapis incomplets, pots annexes, jetons impairs | `cargo test --release --test attaque` dans `solver/` |
| Commission recomptée, 60 000 coups | Aucun écart | la même |
| ICM contre l'énumération de tous les ordres d'arrivée, 4 000 tables | Aucun écart | la même |
| Prix et primes retrouvés après 30 000 coups de tournoi | Aucun écart | la même |
| Gains de 314 puzzles de turn et de rivière recomptés main par main | Pire écart 0,0007 % du pot | `puzzles recompter --graines 40` |
