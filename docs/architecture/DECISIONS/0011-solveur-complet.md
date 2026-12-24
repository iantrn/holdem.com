# 0011. Solveur du préflop à la rivière, réponse en une seconde

**Contexte.** L'utilisateur veut un solveur complet et une stratégie en une seconde au plus. Un flop entier demande une quarantaine de secondes sur quatre cœurs ; un coup entier depuis le préflop, bien davantage. Aucun calcul exact ne tient dans la seconde avant le turn.

**Décision.** Trois régimes, chacun annoncé à l'écran avec son écart à l'équilibre.

| Moment | Ce qui est calculé | Quand |
|---|---|---|
| Préflop | 17 situations résolues d'avance, en natif | Lecture immédiate |
| Flop | Le même solveur qu'à l'ADR 0008, sur une partie des turns et des rivières | Une seconde |
| Turn, rivière | Toutes les cartes, à partir des ranges arrivées là | Une seconde à chaque carte |

Le calcul de toutes les cartes reste proposé pour le flop : « Calculer avec toutes les cartes ».

## Préflop

**Situations.** Huit profondeurs en tête-à-tête, de 15 à 200 bb, et neuf duels de table à six après une ouverture ou en bataille de blindes. Les autres joueurs sont supposés couchés et la range d'ouverture vient des chartes. À trois joueurs, un équilibre ne garantit plus rien à celui qui le joue : hors de portée.

**Méthode.** Une première passe, rapide et à mains regroupées après le flop, écarte les actions qui perdent beaucoup. Ensuite, le préflop et 39 flops représentatifs (59 au-delà de 100 bb) sont résolus ensemble, main par main, par le même algorithme et avec les mêmes échanges entre les deux. Sur chaque flop, 6 turns et 3 rivières par turn. Une taille de mise par rue après le flop. 200 tours de calcul, 400 à 200 bb.

**Corrections.** Deux biais ont été mesurés puis traités.

- 18 suites par flop donnent à chaque main une équité trop haute ou trop basse. La part du pot sans aucune mise est connue avec précision : on ajoute l'écart à chaque arrivée au flop.
- Une main n'apprenait pas la suite d'une action qu'elle ne choisit jamais, et le gain affiché de cette action était faux. Trois décisions sur mille sont jouées au hasard parmi les actions étudiées.

Entre deux jeux de flops indépendants, le gain d'une main varie de 0,1 bb en moyenne quadratique, contre 0,6 avant ces corrections.

**Choix des flops.** `solver/examples/flops.rs` cherche les flops et les poids qui rendent à chaque main de départ la même équité, la même dispersion et les mêmes textures que l'ensemble des 22 100. Écart quadratique moyen sur l'équité d'une main : 0,29 point avec 39 flops, 0,17 avec 59.

**Essai écarté.** La première version gardait les mains regroupées après le flop. Un adversaire parfait y gagnait environ 1,4 bb par coup, dont 1 bb à cause des regroupements. Ses gains par main n'étaient pas publiables.

**Chiffres publiés.** L'écart dans le jeu réduit à ces flops, et un contrôle sur 16 autres flops tirés au hasard, où seul le préflop est imposé. Ce contrôle donne deux bornes : la basse choisit les réponses sur une moitié des flops et les compte sur l'autre ; la haute choisit et compte sur les mêmes. Avec si peu de flops, l'intervalle est large et l'écran le dit. Chaque flop du contrôle est résolu en 120 itérations : à 200 bb, 30 itérations laissaient des flops mal résolus, dont l'adversaire profitait, et l'écart mesuré doublait (0,26 à 0,42 bb au lieu de 0,05 à 0,22). L'option `--verifier` refait ce contrôle sans refaire le calcul.

## Une seconde

- L'échantillon de turns et de rivières est choisi d'après la mémoire de l'arbre et le nombre de cœurs, et repondéré pour que chaque main garde le bon nombre de tirages.
- À chaque carte, la rue est résolue de nouveau à partir des ranges que donne la solution précédente. Rien ne garantit en théorie que la suite recollée vaille l'équilibre du coup entier : c'est le prix de la seconde. Les solutions « toutes les cartes » n'ont pas ce défaut.
- `solver/examples/seconde.rs` mesure ce que perdent les décisions de flop trouvées ainsi, face à une réponse parfaite avec toutes les cartes. L'écran affiche cette mesure.

Mesure du 23 décembre 2026, bouton contre grosse blinde à 100 bb, une taille par rue, 8 flops tirés au hasard. Perte par joueur, en part du pot :

| Turns et rivières gardés | Itérations dans la seconde | Moyenne | Pire |
|---|---|---|---|
| 10 et 4, retenu | 42 | 0,9 % | 2,0 % |
| 6 et 3, sept flops | 90 | 1,3 % | 3,6 % |
| 16 et 6, sept flops | 18 | 1,8 % | 3,2 % |

## Aussi

- **Prélèvement** : pourcentage et plafond, payés par le gagnant. Le jeu n'est plus à somme nulle ; l'écart affiché reste ce que chacun gagnerait à changer de stratégie, en moyenne des deux.
- **Tailles par joueur**, et le droit de miser avant le relanceur d'avant le flop.
- **Stratégie imposée** : une décision fixée, l'adversaire et la suite s'adaptent. Ce n'est plus un équilibre et l'écran le dit.
- **Solutions enregistrées** : la question et sa première rue. Les rues suivantes se recalculent à la demande. L'export garde la question, sans les résultats.

**Conséquence.** Les solutions préflop sont des fichiers séparés, chargés à l'ouverture d'une situation : ils ne pèsent pas dans le JavaScript. Les recalculer demande Rust et environ quatre heures (`scripts/compute-preflop-solver.ts`).
