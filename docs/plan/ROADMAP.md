# Feuille de route

| # | Jalon | Contrôle |
|---|---|---|
| M0 | Produit, architecture, socle | `npm run verify` passe sur le socle |
| M1 | Cartes, évaluateur, actions légales, pots, scénarios | Dénombrements de référence, tests de propriétés, pots annexes, partages, quinte à l'as |
| M2 | Exercices avec retour | Bout en bout : résoudre un exercice et lire pourquoi |
| M3 | Leçons, quiz, progression | Bout en bout : finir une leçon, recharger, progression conservée |
| M4 | Lecteur de main et revue | Une main enregistrée se rejoue rue par rue, revue identique à chaque fois |
| M5 | Ranges, équité, cotes | Échantillonnage conforme à l'énumération exacte, graine fixe |
| M6 | Jeu contre des bots | Des milliers de mains sans action illégale ni erreur de comptabilité ; profils mesurablement différents |
| M7 | Tableau de bord, statistiques, bibliothèque, réglages | Bout en bout : enregistrer, chercher, exporter, supprimer |
| M8 | Adaptatif, accessibilité, performance, livraison | Budgets mesurés, parcours au clavier, installation neuve depuis le README |
| S1 | Solveur postflop à deux joueurs (Rust, WebAssembly) | Écart identique à une meilleure réponse naïve, solution connue retrouvée, flop résolu dans le navigateur |
| S2 | Solveur du préflop à la rivière, réponse en une seconde | Chaque rue répond en une seconde au plus dans le navigateur (`npm run bench`) ; situations préflop calculées d'avance, écart à l'équilibre publié et contrôlé sur des flops jamais vus ; stratégie imposée exploitée par l'adversaire ; solution enregistrée puis rouverte |

## Nouvelles fonctionnalités

Choix expliqué dans `docs/product/IDEAS.md`. Chaque critère est contrôlé par un test, sauf mention contraire. Pour toutes : lisible à 1 440 et 375 px, axe sans défaut, `npm run verify` au vert.

### F1. Bilan de fin de main

- À la fin d'une main, en guidé comme en défi, la table montre chaque décision du joueur avec sa rue, son action et son verdict. Rien n'est à enregistrer.
- Une décision acceptable ou à revoir affiche sa raison ; les thèmes à travailler mènent à leur leçon.
- Les verdicts du bilan, de l'avis guidé et de la revue de la main enregistrée sont identiques.
- Une main reprise d'une situation ne juge que les décisions prises à la table.
- En défi, aucun avis n'apparaît avant la fin de la main.

### F2. Séances de 10 questions

- L'entraînement adaptatif et les séries s'arrêtent après 10 réponses et montrent un bilan : score, chaque question avec ses cartes, la réponse donnée et le verdict.
- On peut arrêter plus tôt et obtenir le même bilan.
- « Refaire les erreurs » repose les questions ratées, et elles seules. La cote ne change pas et la révision du lendemain reste prévue.
- Un Rush terminé montre aussi les questions ratées et propose de les refaire.

### F3. Charte de mémoire

- Chaque charte s'ouvre en grille vide à peindre, avec les actions de cette charte, à la souris, au doigt et au clavier.
- La vérification sépare quatre cas : juste, oubliée, en trop, mauvaise action. Le recouvrement est compté en combinaisons, et vaut 100 % seulement pour une copie parfaite.
- Le meilleur recouvrement de chaque charte est gardé, exporté et importé. Un export plus ancien reste importable.
- L'écran dit que le décompte est exact et que la charte est heuristique.

### F4. Sens des erreurs

- Les statistiques séparent quatre tendances : se coucher, suivre, rester passif et miser ou relancer à tort.
- Chaque tendance compte les erreurs sur les occasions de la commettre, avec un intervalle à 95 %. Sous 10 occasions, aucun taux n'est affiché.
- Une tendance n'est mise en avant que si tout son intervalle dépasse la moyenne des quatre.
- Les réponses déjà enregistrées sont prises en compte, sans changer le modèle de données.
- 5 000 réponses s'analysent en moins de 200 ms.

### F5. La meilleure main possible

- Nouveau type de question : un tableau de 3 à 5 cartes, quatre catégories, une seule bonne réponse, exacte.
- La réponse est comparée, dans les tests, à une énumération de toutes les mains de deux cartes.
- Chaque choix explique pourquoi la catégorie est impossible ou battue, et la correction nomme une main qui donne la meilleure.
- Le type se choisit dans « Composer une série » et entre dans l'entraînement, le Rush et les statistiques.

## Solveur de table, 2 à 9 joueurs

Critères écrits avant le travail ; preuves dans `docs/solver/RAPPORT-FINAL.md`.

### T1. Moteur de règles et évaluateur

- L'évaluateur donne le même classement qu'un second sur les 133 784 560 mains de sept cartes.
- Relance minimale égale à la dernière relance complète ; tapis incomplets, seuls ou cumulés ; pots annexes ; mise non suivie ; jeton impair ; tête-à-tête ; prélèvement ; ICM et primes : un test chacun.

### T2. Solveurs

- Kuhn vaut -1/18, l'exploitabilité de Leduc tend vers 0, l'abattage rapide égale la somme naïve, natif et WebAssembly donnent la même solution.

### T3. Tables

- Reprenables, 2 heures de calcul au plus pour le jeu de départ, chargées à la demande, lisibles hors ligne.

### T4. Écran

- Un coup de 2 à 9 joueurs se suit du début à la rivière. Chaque réponse dit sa méthode, son étiquette, son exploitabilité ou « non mesurée », ses simplifications et son écart.
- Réponse complète sous une seconde au 99e centile, interface fluide, dans Chromium, Firefox et WebKit.

## Puzzles

Critères tirés de la demande ; preuves dans `docs/puzzles/RAPPORT.md`.

### P1. Vitesse et tables

- Au 99e centile dans le navigateur : puzzle préflop prêt, et puzzle postflop pris dans la réserve, en moins de 100 ms ; rivière résolue en moins d'une seconde ; interface fluide pendant les calculs.
- Tables calculées en quatre heures au plus.

### P2. Générateur

- Même graine, même version : même puzzle en natif et en WebAssembly. 10 000 graines par scénario sans faute de règle, taux de rejet publié.
- Aucune main dont la note change avec l'erreur du calcul.

### P3. Quatre modes

- Classique, série, puzzle du jour, par thème : jouables sur téléphone et ordinateur, en ligne et hors ligne, au clavier.

## Après la version 1

- Traduction anglaise (les textes passent déjà par `t()`).
- Chartes pour d'autres profondeurs de tapis.
- Import d'autres formats d'historique que celui documenté.
- Comparer les conseils heuristiques aux solutions du solveur et corriger les écarts : trois règles recalées à deux joueurs (`docs/nuit/DECISIONS.md`, idée 12). Restent les semi-bluffs au turn, les pots sur-relancés, les paiements à la rivière et les coups à trois.
- Bibliothèque de ranges : plusieurs tailles de relance à tapis profond, d'autres répartitions de prix (`docs/nuit/RANGES.md`). Solutions de flops pour plus de situations : `scripts/couverture-flops.ts`, puis `tables flop`.
