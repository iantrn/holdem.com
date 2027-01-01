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
| R1 | Validé : refonte visuelle de tous les écrans, thème sombre par défaut (`docs/design/DIRECTION.md`, ADR 0009) |
| S1 | Validé : solveur postflop à deux joueurs, écran « Solveur », outil en ligne de commande |
| F1 | Validé : bilan de fin de main à la table, mêmes verdicts que la revue |
| F2 | Validé : séances de 10 questions, bilan, « Refaire les erreurs », aussi après un Rush |
| F3 | Validé : charte de mémoire, quatre cas, recouvrement en combinaisons, meilleure copie gardée et exportée |
| F4 | Validé : sens des erreurs dans les statistiques, calculé sur les réponses déjà enregistrées |
| F5 | Validé : question « La meilleure main possible », réponse exacte par énumération |
| S2 | Validé : solveur du préflop à la rivière. 17 situations préflop calculées d'avance, chaque rue en une seconde, calcul complet au choix, prélèvement, tailles par joueur, stratégie imposée, solutions enregistrées (ADR 0011) |
| T1 à T4 | Validé : solveur de table de 2 à 9 joueurs, préflop à la rivière, tables à la demande et hors ligne, trois navigateurs (`docs/solver/RAPPORT-FINAL.md`) |
| P1 | Validé : mode Puzzles, avant et après le flop, quatre modes, hors ligne (`docs/puzzles/RAPPORT.md`) |
| N1 | Validé : notes des puzzles stables face à un calcul dix fois plus long, règles et gains recomptés à part, cinquante flops par situation (`docs/nuit/RAPPORT.md`) |
| N2 | Validé : points faibles par thème, position, rue et sens, « Mes faiblesses », progression, export et import |
| N3 | Validé : mains complètes en tête-à-tête contre la stratégie du solveur, relecture, mains coûteuses |
| N4 | Validé : écran de résultat lisible sur téléphone, main du joueur en clair sur la table (`docs/nuit/DECISIONS.md`) |
| N5 | Validé : dix des douze idées de `docs/plan/PROPOSITIONS.md`, deux abandonnées après mesure (`docs/nuit/JOURNAL.md`). Jouer en un geste, séance du jour, passerelles entre leçons et puzzles, sigles expliqués, exercices dans l'écran, tableau de progrès unique, une porte pour les solveurs, place fixe, maîtrise par thème, conseil recalé sur le solveur |
| R2 | Validé : seconde refonte visuelle, « le tapis vert », tous les écrans, thèmes clair et sombre (`docs/design/DIRECTION.md`, ADR 0012). Aucun calcul, note ou fonctionnalité changé |
| N6 | Validé : bibliothèque de ranges, 158 tables en six formats, de 2 à 9 joueurs, avec EV ; 60 situations de flop de plus (`docs/nuit/RANGES.md`, ADR 0013). 15 tables signalées à l'écran |

## Dernières vérifications

| Contrôle | Résultat |
|---|---|
| `npm run verify` | PASS au commit de chaque jalon |
| Installation neuve (`git clone`, `npm install`, `dev`, `build`, `preview`, `verify`) | PASS |
| Mains de bots contre un joueur aux actions aléatoires, tapis inégaux | PASS, 24 597 mains, aucune action illégale, aucune erreur de compte |
| Mise à jour d'une version à l'autre avec page en cache HTTP, puis hors ligne | PASS, défaut reproduit avant correction |
| Solveur contre meilleure réponse naïve, problèmes au hasard, et rivière à solution connue | PASS ; trois erreurs glissées exprès sont détectées |
| `npm run solver:test` (Rust) | PASS |
| `npm run solver:compare`, natif contre WebAssembly | PASS |
| `npm run e2e:navigateurs`, Firefox et WebKit | PASS, voir `docs/puzzles/RAPPORT.md` |
| `npm run bench:table`, quatre configurations | PASS, voir `docs/solver/BASELINE.md` |
| `npm run puzzles:compare -- --lots`, natif contre WebAssembly, 236 000 graines | PASS |
| `npm run bench:puzzles`, trois navigateurs | PASS, voir `docs/solver/BASELINE.md` |
| `npx tsx scripts/parcours-puzzles.ts`, site construit, quatre formats | PASS |
| `npm run bench` | PASS, voir ci-dessous |

Mesures du 24 décembre 2026, après T4, 95e centile, Xeon 2,1 GHz à 4 cœurs, Node 22 et Chromium sans affichage :

| Mesure | Résultat | Budget |
|---|---|---|
| JavaScript initial (gzip), 1er janvier | 87,4 Ko | 130 Ko |
| Total JavaScript et CSS (gzip), 1er janvier | 341,4 Ko | 400 Ko |
| Module du solveur (gzip), 25 décembre | 77,4 Ko | 80 Ko |
| Module des puzzles (gzip), 25 décembre | 106,5 Ko | 110 Ko |
| Première visite, sans les tables, 1er janvier | 2,2 Mo | 10 Mo |
| Tables à la demande, 1er janvier | 760,6 Mo, site 762,8 Mo | 1 Go pour le site (plafond de 100 Mo levé, ADR 0013) |
| Contenu principal, processeur ×4 | 556 ms | 2 500 ms |
| Répondre à un exercice, processeur ×4 | 69 ms | 200 ms |
| Avancer dans une main, processeur ×4 | 22 ms | 200 ms |
| Changer de rubrique, processeur ×4 | 163 ms (médiane 139) | 200 ms |
| Équité main contre main, exacte, préflop | 155 ms | 1 500 ms |
| Équité range contre range au flop | 322 ms | 1 000 ms |
| Décision d'un bot | 2,1 ms | 50 ms |
| Sens des erreurs sur 5 000 réponses | 164 ms | 200 ms |
| Solveur en une seconde, rivière | 117 ms | 1 000 ms |
| Solveur en une seconde, turn | 918 ms | 1 000 ms |
| Solveur en une seconde, flop | 894 ms | 1 000 ms |
| Solveur, rivière à 0,5 % du pot | 0,1 s | 2 s |
| Solveur, turn à 0,5 % du pot | 0,9 s | 10 s |
| Solveur, flop à 0,5 % du pot | 36 s | 60 s |

Solveur à 0,5 % : une mesure par cas. Partout, ranges bouton contre grosse blinde à 100 bb, une taille de mise par rue, dans Chromium. Le même flop avec deux tailles au flop demande 0,9 Go et plus d'une minute et demie ; avec deux tailles partout, 2,2 Go, durée non mesurée.

Le téléphone est simulé en ralentissant le processeur : aucun appareil réel n'a été testé.

## Limites connues

- Première ouverture d'« Exercices » depuis l'accueil, processeur ×4 : 320 à 390 ms, au-dessus du budget de 200 ms. L'indicateur de chargement paraît en moins de 20 ms. Même durée avant F1 à F5 (371 ms de médiane des deux côtés, 11 mesures).
- Le bilan d'une séance ou d'une main non enregistrée se perd en quittant l'écran. Une séance compte toujours 10 questions.
- Le sens des erreurs dépend des exercices choisis, et ne compte pas les décisions prises à la table.
- Conseils, revues et bots sont heuristiques. Après le flop, à deux joueurs, le conseil contredit encore le solveur dans 17,9 % des décisions bien tranchées (intervalle à 95 % : 15,9 à 20,1), surtout sur les semi-bluffs au turn et en pot sur-relancé. Rien n'est mesuré à trois joueurs et plus.
- L'état d'un thème (acquis, en cours, à renforcer) demande vingt réponses différentes. Cote implicite et SPR n'ont pas assez de questions pour en avoir un.
- Sont résolus : le tapis ou fold en tête-à-tête, jusqu'à 12 bb, et ce que montrent « Solveur » et « Solveur préflop ».
- Solveur de table : au-delà de deux joueurs, approximation ou heuristique, jamais un équilibre certifié. 65 situations de flop résolues d'avance, soit 90 % des coups à deux de la bibliothèque ; ailleurs, calcul en direct avec 5 % d'écart médian. Le reste est dans `docs/solver/RAPPORT-FINAL.md`.
- Le module du solveur pèse 77,4 Ko pour 80 permis, et l'ensemble du JavaScript et du CSS 341,4 Ko pour 400 (limite relevée de 320 à 400 le 26 décembre, à la demande de l'utilisateur).
- Puzzles : aucun flop ni turn à trois joueurs, rien après le flop à quatre et plus (`docs/puzzles/CONFORMITE.md`). Après le flop, les décisions où deux actions se valent ne sont pas posées. Revoir un puzzle de turn demande jusqu'à cinq secondes.
- Mains contre le solveur : après le flop, les notes sont indicatives et n'entrent pas dans les points faibles.
- Écrans « Solveur » et « Solveur préflop » : deux joueurs, pas de pot à trois. La solution vaut pour les ranges et les tailles saisies.
- En une seconde, le flop n'est calculé que sur une partie des turns et des rivières, et chaque rue suivante est résolue de nouveau. L'écran donne l'écart et la perte mesurée. Avec beaucoup de tailles et des ranges très larges, la seconde ne suffit pas : l'écran le dit. Depuis les 17 situations préflop, sur J♠ 4♥ 2♥, l'écart du jeu réduit va de 1 à 3,6 % du pot, et 5,1 % en bataille de blindes. Mesures faites sur 4 cœurs ; un appareil plus lent répond aussi en une seconde, moins précisément.
- Préflop : 17 situations fixes, une taille par relance, une taille de mise par rue après le flop, 39 flops représentatifs, 59 au-delà de 100 bb. Un gain par main est une estimation, à 0,1 bb près environ. Contrôle sur 16 flops tirés au hasard, seul le préflop étant imposé : un adversaire parfait gagnerait au plus 0,11 à 0,23 bb par coup selon la situation (borne haute).
- Avec un joueur à tapis et un pot annexe, l'équité est comparée au pot total : le conseil peut sous-estimer un paiement. L'écran le signale.
- Chartes préflop prévues pour 100 bb. Au-dessous de 60 bb, l'écran prévient qu'elles sont moins sûres ; un prix inhabituel est jugé à la cote.
- Import d'un seul format texte, propre au projet (`docs/product/FORMAT-MAINS.md`).
- Interface en français seulement. Pas de son.
- Sous 320 px de large (téléphone zoomé à 200 %), quelques écrans défilent horizontalement.
- Un réglage de nom, de dessin ou de notes de range non enregistré se perd en quittant l'éditeur. Les notes, elles, sont gardées en brouillon jusqu'au rechargement.
- Lecteurs d'écran : structure contrôlée par axe, aucun essai avec un lecteur réel. Le solveur est testé dans Chromium, Firefox et WebKit, le reste dans Chromium seulement.

**Prochaine action** : à la demande de l'utilisateur, fusionner `nuit` dans `main` et publier. `nuit` contient la bibliothèque de ranges, terminée ; le site en ligne (`gh-pages`) a seulement la correction du solveur, que `main` n'a pas encore. Ensuite, la feuille de route (`docs/plan/ROADMAP.md`) : les semi-bluffs au turn sont l'écart le plus net du conseil. Idées de réserve : 6, 12 et 21 de `docs/product/IDEAS.md`.
