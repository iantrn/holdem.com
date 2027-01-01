# Holdem Solo

Application web pour apprendre et pratiquer le Texas Hold'em No-Limit, seul, en français. Tout fonctionne dans le navigateur, sans compte ni serveur, et hors ligne après la première visite.

- **Apprendre** : 25 leçons courtes avec quiz et glossaire.
- **Exercices** : 50 spots commentés, 7 types de questions générées, défi du jour, séances adaptatives de 10 questions avec bilan, Rush, révision des erreurs.
- **Puzzles** : des mains générées à la demande, avant ou après le flop. Choisir son action, lire la correction chiffrée, progresser avec une cote. Classique, série de 3 ou 5 minutes, puzzle du jour, entraînement par thème, « Mes faiblesses ».
- **Séance du jour** : révisions, erreurs, point faible et question du jour, depuis l'accueil.
- **Jouer** : 1 à 5 bots de styles différents, trois tables prêtes, une place fixe au choix, avec indices ou en mode défi, et un bilan de vos décisions à la fin de chaque main. En tête-à-tête, un adversaire qui joue la stratégie du solveur, et la relecture chiffrée de chaque décision.
- **Analyser** : saisir ou importer une main, la rejouer rue par rue, lire une revue de chaque décision.
- **Étudier** : bibliothèque de ranges préflop calculées, 158 tables de 2 à 9 joueurs (cash, tournoi, sit and go, spin, primes), à parcourir action par action et à prolonger au flop ; chartes à consulter ou à reconstituer de mémoire, éditeur de ranges, équité, cotes, combinaisons, tapis courts, solveur du préflop à la rivière à deux joueurs, solveur de table de 2 à 9 joueurs avec la fiabilité de chaque réponse.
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

## Mettre en ligne

```bash
npm run deploy
```

Construit le site sur votre ordinateur et l'envoie sur la branche `gh-pages`, servie par GitHub Pages. À lancer après `npm run verify`, tout étant commité. Une seule fois, dans les réglages du dépôt sur GitHub : « Pages », « Deploy from a branch », branche `gh-pages`, dossier `/ (root)`.

## Vérifier

```bash
npm run verify
```

Lance lint, types, tests, construction, budget de poids et tests dans le navigateur. Les tests du navigateur demandent Chromium, à installer une fois :

```bash
npx playwright install chromium
```

`npm run verify:quick` fait la même chose sans navigateur. `npm run bench` mesure les performances sur la version construite, `npm run bench:table` celles du solveur de table, `npm run bench:puzzles` celles des puzzles. `npm run e2e:navigateurs` rejoue les tests du solveur dans Firefox et WebKit, s'ils sont installés (`npx playwright install firefox webkit`).

## Solveur en ligne de commande

L'écran « Solveur » n'a besoin de rien de plus. Avec [Rust](https://rustup.rs), le même moteur s'utilise aussi en natif, plus vite et sans la limite de mémoire du navigateur :

```bash
cd solver && cargo run --release -- --tableau "Qs Jh 2h" --hors "22-99, A2s+, KTs+" --en "22+, A2s+, KTs+, AJo+" --pot 5.5 --tapis 97.5
```

`--aide` liste les options. Après une modification de `solver/src`, `npm run solver:build` recompile le module de l'application (cible `wasm32-unknown-unknown`).

### Tables du solveur de 2 à 9 joueurs

L'écran « Solveur de table » lit des solutions calculées d'avance, dans `public/tables/`. Elles se téléchargent à la demande et restent disponibles hors ligne une fois lues. Pour les recalculer ou en ajouter (`docs/solver/RAPPORT-FINAL.md` donne les durées) :

```bash
cd solver && cargo run --release --bin tables -- preflop
```

```bash
cd solver && cargo run --release --bin tables -- flop
```

```bash
npm run tables:pack
```

Un calcul interrompu reprend où il en était.

### Tables des puzzles

Le mode « Puzzles » a ses propres tables, dans `public/tables/puzzles/`. [docs/puzzles/RAPPORT.md](docs/puzzles/RAPPORT.md) donne les durées et toutes les commandes de contrôle.

```bash
cd solver && cargo run --release --bin puzzles -- apprendre
```

```bash
cd solver && cargo run --release --bin puzzles -- flops
```

```bash
cd solver && cargo run --release --bin puzzles -- preflop
```

Met à plat les solutions de l'écran « Solveur préflop », que l'étape suivante relit :

```bash
npx tsx scripts/puzzles-solveur.ts
```

```bash
cd solver && cargo run --release --bin puzzles -- assembler
```

```bash
npm run puzzles:pack
```

## Vos données

Leçons, réponses, mains, ranges et notes restent dans la base locale du navigateur (IndexedDB). Effacer les données de navigation les supprime : l'écran « Paramètres » permet de les exporter et de les réimporter.

## Nature des conseils

Chaque chiffre est étiqueté exact, estimation, heuristique ou solveur. La revue des mains et les bots suivent des règles écrites pour ce projet : ce n'est pas un solveur. Sont réellement résolus : le jeu « tapis ou fold » en tête-à-tête, et ce que montrent « Solveur » et « Solveur préflop » dans « Étudier ». « Solveur de table » étiquette chaque réponse : au-delà de deux joueurs, ce n'est jamais un équilibre certifié. Contre le solveur en tête-à-tête, les notes d'après flop sont indicatives : elles ne comptent pas dans vos points faibles.

## Documentation

- [Produit](docs/product/PRODUCT.md) et [format texte des mains](docs/product/FORMAT-MAINS.md)
- [Architecture](docs/architecture/ARCHITECTURE.md) et [décisions](docs/architecture/DECISIONS/)
- Puzzles : [décisions](docs/puzzles/DECISIONS.md) et [rapport](docs/puzzles/RAPPORT.md)
- Points faibles et mains contre le solveur : [décisions](docs/nuit/DECISIONS.md) et [rapport](docs/nuit/RAPPORT.md)
- [Feuille de route](docs/plan/ROADMAP.md) et [état](docs/plan/STATUS.md)
