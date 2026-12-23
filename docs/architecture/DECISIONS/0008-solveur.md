# 0008. Solveur postflop en Rust

**Contexte.** Résoudre un flop range contre range demande des centaines de millions de cases mises à jour des dizaines de fois. TypeScript ne le permet pas dans un temps raisonnable.

**Décision.** Un moteur Rust sans dépendance (`solver/`), compilé en WebAssembly pour l'application et en outil natif pour la ligne de commande. Le module compilé est versionné (`src/workers/solver.wasm`) : utiliser ou modifier l'application ne demande pas Rust. Une empreinte des sources (`solver/wasm.sha256`), contrôlée par les tests, interdit un module périmé.

**Portée.** Deux joueurs, du flop, du turn ou de la rivière jusqu'à l'abattage. Ranges, pot, tapis et tailles de mise au choix. Toutes les cartes à venir sont énumérées, sans regroupement de mains. Plus de deux joueurs : hors de portée. Le préflop, le prélèvement et la réponse en une seconde sont venus ensuite (ADR 0011).

**Méthode.**

- Minimisation du regret actualisée (DCFR), les joueurs mis à jour tour à tour.
- Cartes équivalentes par échange de couleurs calculées une seule fois, si les deux ranges sont elles aussi symétriques.
- Regrets et stratégies en 16 bits avec une échelle par nœud : 4 octets par action et par main.
- Le calcul est coupé à la première carte à venir. Un calculateur tient la rue de départ, chacun tient une part des suites. Ils ne partagent aucune mémoire : pas besoin des en-têtes d'isolation qu'exige `SharedArrayBuffer`, et chaque worker dispose de ses propres 4 Go.
- Les résultats des branches sont additionnés dans un ordre fixe : la solution est identique quel que soit le nombre de cœurs.

**Chiffre affiché.** L'écart à l'équilibre est mesuré par une meilleure réponse exacte des deux joueurs, en part du pot. C'est l'exploitabilité dans l'arbre de mises choisi, pas dans le poker réel.

**Contrôles.** Dénombrement des mains, rivière polarisée à solution connue, gains et meilleure réponse recalculés naïvement main par main sur des problèmes tirés au hasard (`solver/tests/reference.rs`).

**Conséquence.** La politique de sécurité autorise `'wasm-unsafe-eval'`, qui ne permet que la compilation de modules WebAssembly.
