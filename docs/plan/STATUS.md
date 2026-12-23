# État

| Jalon | État |
|---|---|
| M0 | Validé |
| M1 | Validé |
| M2 | Validé : 50 spots, 7 générateurs, entraînement adaptatif, thèmes, séries, Rush, défi du jour, révision espacée |
| M3 | Validé : 25 leçons en 5 parcours, quiz, reprise, signets, recherche, glossaire |
| M4 | Validé : lecteur rue par rue, revue heuristique reproductible, saisie, import et export texte, variantes, 6 mains d'exemple commentées |
| M5 | Validé : chartes, éditeur et comparaison de ranges, équité exacte ou échantillonnée, cotes, cartes utiles, tailles, combinaisons, tapis courts |
| M6 | Validé : table de 2 à 6 places, 5 profils de bots mesurés, modes guidé et défi, reprise d'un exercice ou d'une main |
| M7 | Validé : accueil, statistiques avec intervalles, bibliothèque, paramètres, export, import, effacement |
| M8 | Validé : entraînement adaptatif, axe en clair et en sombre, parcours au clavier seul, hors ligne, budgets mesurés, installation neuve depuis le README, deux relectures critiques traitées |
| R1 | Validé : refonte visuelle de tous les écrans, thème sombre par défaut (`docs/design/DIRECTION.md`, captures avant et après, ADR 0009) |
| S1 | Validé : solveur postflop à deux joueurs, écran « Solveur », outil en ligne de commande |
| F1 | Validé : bilan de fin de main à la table, mêmes verdicts que la revue |
| F2 | Validé : séances de 10 questions, bilan, « Refaire les erreurs », aussi après un Rush |
| F3 | Validé : charte de mémoire, quatre cas, recouvrement en combinaisons, meilleure copie gardée et exportée |
| F4 | Validé : sens des erreurs dans les statistiques, calculé sur les réponses déjà enregistrées |
| F5 | Validé : question « La meilleure main possible », réponse exacte par énumération |

## Dernières vérifications

| Contrôle | Résultat |
|---|---|
| `npm run verify` | PASS au commit de chaque jalon |
| Installation neuve (`git clone`, `npm install`, `dev`, `build`, `preview`, `verify`) | PASS |
| Mains de bots contre un joueur aux actions aléatoires, tapis inégaux | PASS, 24 597 mains, aucune action illégale, aucune erreur de compte |
| Mise à jour d'une version à l'autre avec page en cache HTTP, puis hors ligne | PASS, défaut reproduit avant correction |
| Solveur contre meilleure réponse naïve, problèmes au hasard, et rivière à solution connue | PASS ; trois erreurs glissées exprès sont détectées |
| `npm run bench` | PASS, voir ci-dessous |

Mesures du 23 décembre 2026, après la refonte visuelle, 95e centile, Xeon 2,8 GHz à 4 cœurs, Node 22 et Chromium sans affichage :

| Mesure | Résultat | Budget |
|---|---|---|
| JavaScript initial (gzip) | 79,7 Ko | 130 Ko |
| Total JavaScript et CSS (gzip) | 255,4 Ko | 320 Ko |
| Contenu principal, processeur ×4 | 548 ms | 2 500 ms |
| Répondre à un exercice, processeur ×4 | 46 ms | 200 ms |
| Avancer dans une main, processeur ×4 | 15 ms | 200 ms |
| Changer de rubrique, processeur ×4 | 142 ms | 200 ms |
| Équité main contre main, exacte, préflop | 186 ms | 1 500 ms |
| Équité range contre range au flop | 273 ms | 1 000 ms |
| Décision d'un bot | 2,1 ms | 50 ms |
| Module du solveur (gzip) | 48 Ko | 80 Ko |
| Solveur, rivière à 0,5 % du pot | 0,1 s | 2 s |
| Solveur, turn à 0,5 % du pot | 0,8 s | 10 s |
| Solveur, flop à 0,5 % du pot | 40 s | 60 s |

Solveur : une mesure par cas, ranges bouton contre grosse blinde à 100 bb, une taille de mise par rue, dans Chromium. Le même flop avec deux tailles au flop demande 0,9 Go et plus d'une minute et demie ; avec deux tailles partout, 2,2 Go, durée non mesurée.

Le téléphone est simulé en ralentissant le processeur : aucun appareil réel n'a été testé.

## Limites connues

- Conseils, revues et bots sont heuristiques. Sont résolus : le tapis ou fold en tête-à-tête, jusqu'à 12 bb, et ce que l'on pose dans « Solveur ».
- Solveur : deux joueurs, à partir du flop. Pas de préflop, pas de pot à trois. La solution vaut pour les ranges et les tailles saisies. Elle ne s'enregistre pas et se perd au rechargement.
- Avec un joueur à tapis et un pot annexe, l'équité est comparée au pot total : le conseil peut sous-estimer un paiement. L'écran le signale.
- Chartes préflop prévues pour 100 bb. Au-dessous de 60 bb, l'écran prévient qu'elles sont moins sûres ; un prix inhabituel est jugé à la cote.
- Import d'un seul format texte, propre au projet (`docs/product/FORMAT-MAINS.md`).
- Interface en français seulement. Pas de son.
- Sous 320 px de large (téléphone zoomé à 200 %), quelques écrans défilent horizontalement.
- Un réglage de nom, de dessin ou de notes de range non enregistré se perd en quittant l'éditeur. Les notes, elles, sont gardées en brouillon jusqu'au rechargement.
- Lecteurs d'écran : structure contrôlée par axe, aucun essai avec un lecteur réel. Tests dans Chromium uniquement.

**Prochaine action** : F5, la meilleure main possible (`ROADMAP.md`, « Nouvelles fonctionnalités »).
