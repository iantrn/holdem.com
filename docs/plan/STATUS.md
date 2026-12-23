# État

| Jalon | État |
|---|---|
| M0 | Validé |
| M1 | Validé |
| M2 | Validé : 50 spots, 6 générateurs, entraînement adaptatif, thèmes, séries, Rush, défi du jour, révision espacée |
| M3 | Validé : 25 leçons en 5 parcours, quiz, reprise, signets, recherche, glossaire |
| M4 | Validé : lecteur rue par rue, revue heuristique reproductible, saisie, import et export texte, variantes, 6 mains d'exemple commentées |
| M5 | Validé : chartes, éditeur et comparaison de ranges, équité exacte ou échantillonnée, cotes, cartes utiles, tailles, combinaisons, tapis courts |
| M6 | Validé : table de 2 à 6 places, 5 profils de bots mesurés, modes guidé et défi, reprise d'un exercice ou d'une main |
| M7 | Validé : accueil, statistiques avec intervalles, bibliothèque, paramètres, export, import, effacement |
| M8 | Validé : entraînement adaptatif, axe en clair et en sombre, parcours au clavier seul, hors ligne, budgets mesurés, installation neuve depuis le README, deux relectures critiques traitées |

## Dernières vérifications

| Contrôle | Résultat |
|---|---|
| `npm run verify` | PASS au commit de chaque jalon |
| Installation neuve (`git clone`, `npm install`, `dev`, `build`, `preview`, `verify`) | PASS |
| Mains de bots contre un joueur aux actions aléatoires, tapis inégaux | PASS, 24 597 mains, aucune action illégale, aucune erreur de compte |
| Mise à jour d'une version à l'autre avec page en cache HTTP, puis hors ligne | PASS, défaut reproduit avant correction |
| `npm run bench` | PASS, voir ci-dessous |

Mesures du 23 décembre 2026, 95e centile, Xeon 2,8 GHz à 4 cœurs, Node 22 et Chromium sans affichage :

| Mesure | Résultat | Budget |
|---|---|---|
| JavaScript initial (gzip) | 74,7 Ko | 130 Ko |
| Total JavaScript et CSS (gzip) | 234,7 Ko | 320 Ko |
| Contenu principal, processeur ×4 | 508 ms | 2 500 ms |
| Répondre à un exercice, processeur ×4 | 36 ms | 200 ms |
| Avancer dans une main, processeur ×4 | 25 ms | 200 ms |
| Changer de rubrique, processeur ×4 | 96 ms | 200 ms |
| Équité main contre main, exacte, préflop | 226 ms | 1 500 ms |
| Équité range contre range au flop | 282 ms | 1 000 ms |
| Décision d'un bot | 2,2 ms | 50 ms |

Le téléphone est simulé en ralentissant le processeur : aucun appareil réel n'a été testé.

## Limites connues

- Conseils, revues et bots sont heuristiques. Seul le tapis ou fold en tête-à-tête, jusqu'à 12 bb, est résolu.
- Avec un joueur à tapis et un pot annexe, l'équité est comparée au pot total : le conseil peut sous-estimer un paiement. L'écran le signale.
- Chartes préflop prévues pour 100 bb. Au-dessous de 60 bb, l'écran prévient qu'elles sont moins sûres ; un prix inhabituel est jugé à la cote.
- Import d'un seul format texte, propre au projet (`docs/product/FORMAT-MAINS.md`).
- Interface en français seulement. Pas de son.
- Sous 320 px de large (téléphone zoomé à 200 %), quelques écrans défilent horizontalement.
- Un réglage de nom, de dessin ou de notes de range non enregistré se perd en quittant l'éditeur. Les notes, elles, sont gardées en brouillon jusqu'au rechargement.
- Lecteurs d'écran : structure contrôlée par axe, aucun essai avec un lecteur réel. Tests dans Chromium uniquement.

**Prochaine action** : utiliser l'application, puis choisir dans « Après la version 1 » de `ROADMAP.md`.
