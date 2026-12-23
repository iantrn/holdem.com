# Holdem Solo

Application web pour apprendre et pratiquer le Texas Hold'em No-Limit, seul, en français. Tout fonctionne dans le navigateur, sans compte ni serveur, et hors ligne après la première visite.

- **Apprendre** : 25 leçons courtes avec quiz et glossaire.
- **Exercices** : 50 spots commentés, 6 types de questions générées, défi du jour, entraînement adaptatif, Rush, révision des erreurs.
- **Jouer** : 1 à 5 bots de styles différents, avec indices ou en mode défi.
- **Analyser** : saisir ou importer une main, la rejouer rue par rue, lire une revue de chaque décision.
- **Étudier** : chartes, éditeur de ranges, équité, cotes, combinaisons, tapis courts.
- **Bibliothèque, statistiques, paramètres** : recherche, étiquettes, export, import, suppression.

Il n'y a ni adversaire humain, ni argent, ni solde : les tapis n'existent que pendant la main en cours.

## Installer et lancer

Il faut [Node.js](https://nodejs.org) 22.12 ou plus récent.

```bash
npm install
```

```bash
npm run dev
```

Ouvrir ensuite l'adresse affichée, en général `http://localhost:5173`.

Pour la version construite, plus rapide et utilisable hors ligne :

```bash
npm run build
```

```bash
npm run preview
```

Elle s'ouvre sur `http://localhost:4173`. Le dossier `dist/` est un site statique.

## Vérifier

```bash
npm run verify
```

Lance lint, types, tests, construction, budget de poids et tests dans le navigateur. Les tests du navigateur demandent Chromium, à installer une fois :

```bash
npx playwright install chromium
```

`npm run verify:quick` fait la même chose sans navigateur. `npm run bench` mesure les performances sur la version construite.

## Vos données

Leçons, réponses, mains, ranges et notes restent dans la base locale du navigateur (IndexedDB). Effacer les données de navigation les supprime : l'écran « Paramètres » permet de les exporter et de les réimporter.

## Nature des conseils

Chaque chiffre est étiqueté exact, estimation, heuristique ou solveur. La revue des mains et les bots suivent des règles écrites pour ce projet : ce n'est pas un solveur. Seul le jeu « tapis ou fold » en tête-à-tête est réellement résolu.

## Documentation

- [Produit](docs/product/PRODUCT.md) et [format texte des mains](docs/product/FORMAT-MAINS.md)
- [Architecture](docs/architecture/ARCHITECTURE.md) et [décisions](docs/architecture/DECISIONS/)
- [Feuille de route](docs/plan/ROADMAP.md) et [état](docs/plan/STATUS.md)
