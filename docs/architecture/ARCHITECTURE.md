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
solver         solveur en Rust : postflop compilé dans src/workers/solver.wasm, préflop calculé d'avance en natif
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

## Budgets

Appareil cible : téléphone milieu de gamme, émulé par un ralentissement processeur ×4.

| Mesure | Budget |
|---|---|
| JavaScript initial (gzip) | 130 Ko |
| Total JavaScript et CSS (gzip) | 320 Ko |
| Affichage du contenu principal, ×4 | 2,5 s |
| Réponse à une interaction, ×4 | 200 ms |
| Équité main contre main, exacte, préflop | 1,5 s |
| Équité range contre range au flop | 1 s |
| Décision d'un bot | 50 ms |
| Module du solveur (gzip) | 80 Ko |
| Solveur en une seconde, chaque rue, ordinateur à 4 cœurs | 1 s |
| Solveur à 0,5 % du pot, ordinateur à 4 cœurs : rivière, turn, flop | 2 s, 10 s, 60 s |

## Décisions

Voir `DECISIONS/`.
