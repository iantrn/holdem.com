# Architecture

Application monopage statique : TypeScript, React, Vite. Aucun serveur. Les données vivent dans IndexedDB.

```
src/domain     cartes, évaluateur, moteur de mise, pots, main enregistrée, scénario   pur
src/strategy   ranges, équité, texture, force, bots, revue de main                    pur
src/training   cote d'entraînement, répétition espacée, générateurs, sélection        pur
src/content    leçons, exercices, glossaire, chartes, mains commentées                données
src/storage    IndexedDB, export et import
src/workers    calculs lourds hors du fil d'interface
src/ui         écrans, composants, routage, traduction
solver         solveur en Rust, une crate et deux cibles : src/workers/solver.wasm pour l'application, natif pour les tables
public/tables  tables préflop et flop calculées d'avance, chargées à la demande ; celles des puzzles dans puzzles/
```

Les dépendances vont vers le haut de cette liste uniquement. ESLint refuse le reste, ainsi que `Math.random`, `Date.now` et les API du navigateur dans les couches pures : l'aléa et le temps sont passés en paramètre, tout calcul est donc rejouable.

## Contrats centraux

- **Carte** : entier de 0 à 51, `rang * 4 + couleur`. Texte : `As`, `Td`, `9c`.
- **Montant** : entier, centièmes de grosse blinde. Aucun flottant dans la comptabilité.
- **HandState** : état immuable. `applyAction(state, action)` rend un nouvel état ou lève `IllegalActionError` sans rien modifier.
- **HandRecord** : main enregistrée et versionnée (configuration + actions). Tout le reste (pots, rues, résultat) est recalculé en la rejouant dans le moteur.
- **Scenario** : préfixe de main + objectif + politique de réponse. Le pot et les actions légales viennent du moteur, jamais du fichier.
- **`viewFor(state, place)`** : ce qu'une place a le droit de voir. Les cartes adverses et à venir en sont effacées ; bots et conseils ne reçoivent que cela.

## Calculs lourds

L'équité, la revue de main et les décisions de bot tournent dans un Web Worker, jamais sur le fil d'interface. Le solveur a ses propres workers, un par cœur, et son module WebAssembly (ADR 0008). Mesures : `npm run bench`, résultats dans `docs/plan/STATUS.md`.

## Solveur de table, 2 à 9 joueurs

```
écran           src/ui/screens/study/TableSolver.tsx, via src/ui/study.ts (typé, annulation, échéance)
coordinateur    src/workers/study.worker.ts, puis src/workers/study.ts : une question à la fois
aides           src/workers/solver.worker.ts, au plus un worker par cœur, sans mémoire partagée
tables          src/workers/table-files.ts : liste lue en ligne d'abord, tables gardées pour le hors-ligne
lecture         src/strategy/preflop-table.ts, flop-table.ts ; règles d'équité : rules.ts
```

Une question porte tout le coup : table, prix, cartes, actions. Le worker rejoue le coup dans le moteur Rust, réduit la range de chaque joueur action par action, puis choisit la méthode selon la rue et le nombre de joueurs. Chaque réponse dit sa méthode, son étiquette, son exploitabilité ou « non mesurée », ses simplifications et son écart avec le calcul d'origine. Le calcul s'arrête à 700 ms. Choix et limites : `docs/solver/DECISIONS.md`. Mesures : `docs/solver/BASELINE.md`.

## Puzzles

```
écran           src/ui/screens/Puzzles.tsx et screens/puzzles/
réserve         src/ui/puzzles.ts : au moins trois puzzles prêts par type, remplis en priorité basse
calcul          trois src/workers/puzzle.worker.ts : tables, puzzles longs, main en cours
générateur      solver/src/puzzle/, compilé dans src/workers/puzzle.wasm, à part du solveur
notes, cote     src/strategy/puzzle.ts (lecture), src/training/puzzles.ts (cote, série, puzzle du jour)
```

Une graine et un scénario donnent un puzzle, le même sur tous les appareils pour une version donnée. Le module rend du JSON fait d'entiers ; `src/strategy/puzzle.ts` le relit avec le moteur de règles de l'application, qui refuse toute action illégale. Choix et limites : `docs/puzzles/DECISIONS.md`. Mesures : `docs/puzzles/RAPPORT.md`.

## Points faibles et mains contre le solveur

```
décisions       src/training/decisions.ts : points faibles, tableaux, choix du thème à travailler
stockage        src/storage/repo.ts : décisions notées, thèmes à revoir, mains coûteuses
écrans          screens/puzzles/Weak.tsx et Progress.tsx, screens/play/Duel.tsx
bot et notes    src/strategy/duel.ts, sur les réponses de src/workers/study.ts
```

Un puzzle fini et une main relue écrivent des décisions du même format : thème, position, rue, sens de l'erreur, perte d'EV. Le bot ne reçoit que `viewFor` de sa place et tire ses actions selon les fréquences du calcul ; sans réponse du solveur, un bot à règles joue et l'écran le dit. Seules les notes d'avant le flop alimentent les points faibles. Choix et limites : `docs/nuit/DECISIONS.md`. Mesures : `docs/nuit/RAPPORT.md`.

## Budgets

Appareil cible : téléphone milieu de gamme, émulé par un ralentissement processeur ×4.

| Mesure | Budget |
|---|---|
| JavaScript initial (gzip) | 130 Ko |
| Total JavaScript et CSS (gzip) | 400 Ko |
| Affichage du contenu principal, ×4 | 2,5 s |
| Réponse à une interaction, ×4 | 200 ms |
| Équité main contre main, exacte, préflop | 1,5 s |
| Équité range contre range au flop | 1 s |
| Décision d'un bot | 50 ms |
| Module du solveur (gzip) | 80 Ko |
| Module des puzzles (gzip) | 110 Ko |
| Site publié, tables comprises (limite de GitHub Pages) | 1 Go |
| Un fichier (limite de GitHub) | 100 Mo |
| Première visite, sans les tables | 10 Mo |
| Solveur de table, réponse complète, 99e centile | 1 s |
| Puzzle suivant affiché, depuis la réserve, 99e centile | 100 ms |
| Solveur en une seconde, chaque rue, ordinateur à 4 cœurs | 1 s |
| Solveur à 0,5 % du pot, ordinateur à 4 cœurs : rivière, turn, flop | 2 s, 10 s, 60 s |

## Décisions

Voir `DECISIONS/`.
