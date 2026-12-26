# Rapport de la session de nuit

25 et 26 décembre 2026, branche `nuit`, fusionnée dans `main` et publiée le 26 décembre à la demande de l'utilisateur. Mesures faites dans une machine cloud, Xeon 2,1 GHz à 4 cœurs, sans affichage. **Elles ne valent pas pour un iPad** : aucun iPad réel n'a servi, seulement WebKit 26.6 aux formats iPad Pro 11 (portrait et paysage) et iPhone 15.

## État des objectifs

| Objectif | État | Preuve |
|---|---|---|
| Des puzzles sans réponse fausse | Satisfait dans les limites mesurées | Aucune note changée par un calcul dix fois plus long : 3 250 puzzles de turn et de rivière, 769 mains sur cinq flops neufs |
| 10 000 puzzles par scénario | Satisfait | 21 scénarios, 212 516 puzzles, aucune faute |
| Même résultat en natif et dans le navigateur | Satisfait | 236 000 graines comparées une par une au module WebAssembly, dans Node, aucune différence |
| Règles, pots, commission, ICM | Satisfait | Références écrites à part, plus bas |
| Points faibles et « Mes faiblesses » | Satisfait | `tests/unit/decisions.test.ts`, `tests/e2e/faiblesses.spec.ts` |
| Mains complètes contre le solveur | Satisfait, notes indicatives après le flop | 100 000 mains simulées, `tests/e2e/duel.spec.ts` |
| Écran de résultat lisible sur téléphone, main en clair sur la table | Satisfait | « à 360 × 740, verdict, barres et bouton principal se voient sans défiler », `tests/e2e/main.spec.ts` |
| Postflop à trois joueurs et plus | **Satisfait en partie** | Rivière à trois joueurs seulement, hors classement. Le reste est masqué |
| `noUncheckedIndexedAccess` | **Non satisfait** | 1 276 accès signalés, aucun vrai défaut dans ceux relus : [décision](DECISIONS.md) |
| Essai sur un vrai iPad | **Non satisfait** | Aucun appareil Apple ici |

## Bugs trouvés, preuve et correction

Chaque correction a un test qui échouait avant.

| Bug | Preuve | Correction |
|---|---|---|
| Un puzzle de flop pouvait donner pour « meilleur » un coup qu'un calcul plus long juge mauvais | 10 flops résolus de nouveau : 1,60 % des mains posables | Un bon coup doit coûter moins de 1 % du pot et se jouer au moins 25 % du temps. Le reste n'est plus posé |
| Une action notée « erreur » pour 3,2 à 5,7 % de perte n'en perdait presque aucune dans un calcul plus long : l'erreur était fausse | 8 puzzles sur 2 303, et cinq flops neufs | Une erreur doit coûter au moins 6 % du pot (version 3) |
| Une taille de mise jouée 12 à 24 % du temps disparaissait dans un calcul plus long, au profit de l'autre taille | Un flop neuf : 12,1 %, puis 0,01 % | Quand deux tailles s'offrent, une ligne doit s'y jouer au moins 30 % du temps (version 4) |
| Question posée sur une mise que la solution finit par abandonner | 3♠ 4♥ 4♦ : une mise jouée 7,8 % du temps, puis 0,02 %. Le coup affiché comme meilleur perdait 36 % du pot | Une ligne dont un geste se joue moins de 12 % du temps n'est plus posée |
| Le solveur de table échouait sur certaines sur-relances après le flop : « Cette ligne n'existe pas dans l'arbre calculé » | Trouvé par la simulation de mains complètes | Tailles réelles gardées à part pour les mises et les relances, ligne exacte suivie avant tout arrondi. Ensuite 569 questions de guerre de relances, aucun échec |
| L'écran déjà ouvert bougeait quand un autre se préchargeait, au point de perdre un appui | WebKit, format iPhone : environ un appui sur 15 perdu sur « Démarrer la série » ; 11 écrans et formats sur 54 bougeaient | Règles de style rangées dans leur fichier. 80 essais sur 80 passent ensuite |
| Au format iPad paysage, les choix d'un puzzle passaient sous le bas de l'écran ; « Indice » faisait 32 px, la navigation 36 px | `tests/e2e/ipad.spec.ts` | Choix toujours visibles, cibles d'au moins 44 px |
| Sur téléphone, les six onglets des puzzles se chevauchaient | Capture d'écran | Les onglets défilent |
| La relecture chiffrait une main que le calcul n'avait jamais travaillée (33 % partout) | Capture d'écran | « La solution n'amène jamais cette main ici », sans note |
| Une relance de turn notée « erreur » pour 7 à 8 % de perte n'en perdait presque aucune dans un calcul plus long | 2 puzzles sur 500 dans « Tenir face à une deuxième mise » | Une relance avant la rivière doit coûter au moins 10 % du pot (version 5). Les graines fautives sont dans `tests/unit/puzzles.test.ts` |
| Entre deux actions presque égales, la moins jouée était donnée pour bonne ; un calcul plus long l'abandonne, et la juge parfois mauvaise | Un flop neuf : relance avec deux valets, jouée 37 %, puis 4,2 % du pot perdus. Sur 92 274 mains résolues deux fois : 0 à 0,65 % selon le scénario | Après le flop, une bonne réponse se joue au moins 50 % du temps : plus aucun cas sur ces mains (version 6) |
| À 360 × 740, avec trois ou quatre choix, les boutons cachaient le bas des cartes du joueur | Capture du parcours, puis « table pleine sur un téléphone étroit » | Table remontée quand rien ne dépasse au-dessus, boutons moins hauts. Le test couvre maintenant le flop et les cartes |
| À 360 px, un montant long comme « Miser 12,38 bb » passait sur trois lignes, et la barre des choix cachait le tapis du joueur | Capture du parcours, puis « table pleine sur un téléphone étroit » : 17 px cachés | Texte des boutons à 14 px quand il y a trois choix. Le test contrôle maintenant la plaque du joueur après le flop |
| Au doigt, à 360 × 740, la barre des choix cachait le nom de la main du joueur, ajouté le 26 décembre | Capture du parcours : 6 px cachés | Table des puzzles remontée de 8 px sur les téléphones courts. Même test, aussi au doigt |
| « Revoir un puzzle » et « Mes erreurs » attendaient la fin du calcul de la suite du puzzle précédent : jusqu'à 3,3 s | Échec isolé d'un test sous WebKit, reproduit puis mesuré ; « un puzzle à revoir n'attend pas la suite du puzzle précédent » | Lecture par un worker libre, erreur suivante préparée d'avance. Puzzle lu dans une table : 34 ms au pire dans Chromium |
| Un puzzle à 15 bb où la bonne réponse est « suivre » portait le titre « Tapis ou fold » | Capture du parcours | Thème renommé « Jouer un tapis court » |
| `puzzles controler --help` lançait une heure de contrôle au lieu de l'aide, et une option mal écrite était ignorée | Vu en l'utilisant | Option inconnue refusée |
| À la rivière, contre le solveur, une action sans perte mais presque jamais jouée était donnée pour bonne | Relecture du code, cas ajouté à `tests/unit/duel.test.ts` | Mêmes marges que les puzzles |

Deux tests dépendaient du hasard des puzzles tirés, sans défaut de l'application, et ont chacun échoué une fois dans la dernière vérification. L'un cherchait en 16 puzzles une main avec une suite, que 28 % des mains ont : il en essaie 40. L'autre attendait « Rejouer 1 erreur » même quand une première erreur, laissée en route, restait à rejouer : il compte maintenant les erreurs. Ensuite, 48 essais sur 48 dans Firefox et WebKit.

Trois autres ne passaient que sur une machine assez rapide, et ont échoué au dernier passage, la machine tournant un quart plus lentement. L'un comparait deux mises en page pendant que la relecture de la main se chargeait encore. Le deuxième n'attendait pas « Suite du coup en calcul… », comme le font les autres. Le troisième calculait 107 secondes sur un seul cœur, pour 120 permises : il est partagé en trois fichiers, avec les mêmes graines, les mêmes contrôles et le même délai pour chacun. Ensuite, 72 essais sur 72 pour les deux premiers, et 52 secondes en tout pour le troisième. Un quatrième, à 45 secondes pour 60 permises, recalculait des graines déjà tirées par ses voisins : il les relit.

Contrôles qui n'ont rien trouvé : règles, pots annexes et tapis incomplets sur 60 000 coups, commission sur 60 000 coups, ICM sur 4 000 tables, prix et primes sur 30 000 coups, contre des références écrites à part. Moteurs TypeScript et Rust comparés sur 5 000 coups. Gains de turn et de rivière recomptés main par main : pire écart 0,0007 % du pot.

## Corrections instables, avant et après

« Instable » : un coup donné pour meilleur devient une erreur dans un calcul au moins dix fois plus long.

| Où | Avant | Après |
|---|---|---|
| Flop, 10 flops résolus de nouveau en 1 000 itérations au lieu d'une centaine | 1,60 % des mains posables, 36 % du pot au pire | 0 sur ces flops et dix autres, 2 474 mains posables |
| Turn et rivière, dix fois plus d'itérations | 9 puzzles sur 1 457, soit 0,62 % | 0 sur 3 250, graines jamais vues |
| Cinq flops neufs, un par ligne, 1 000 itérations | Non mesuré : ces flops n'ont servi à aucun réglage | 0 sur 769 mains posables |

Les cinq flops, résolus à 0,05 à 0,13 % du pot de l'équilibre au lieu de 0,29 à 0,35 % :

| Ligne | Flop | Mains posables | Notes changées |
|---|---|---|---|
| Bouton contre grosse blinde, 100 bb | 3♣ 6♣ 9♦ | 189 | 0 |
| Bouton contre grosse blinde, 30 bb | 6♣ 8♦ T♥ | 418 | 0 |
| Milieu contre grosse blinde, 100 bb | 2♣ 5♣ T♦ | 83 | 0 |
| Pot sur-relancé face au bouton | 6♣ J♣ Q♦ | 33 | 0 |
| Pot sur-relancé face au cutoff | 6♣ Q♦ K♣ | 46 | 0 |

Détail à la turn et à la rivière, version 6, 500 graines par scénario à partir de 7 000 000 :

| Scénario | Puzzles | Notes | Notes changées | Perte déplacée, médiane / 99e centile / pire |
|---|---|---|---|---|
| Miser encore à la turn | 500 | 1 000 | 0 | 0,00 / 2,9 / 5,3 % du pot |
| Tenir face à une deuxième mise | 500 | 1 500 | 0 | 0,21 / 4,7 / 9,4 % |
| Prendre l'initiative à la turn | 497 | 994 | 0 | 0,00 / 3,3 / 6,3 % |
| Semi-bluff | 334 | 834 | 0 | 0,16 / 4,1 / 4,7 % |
| Miser pour être payé | 287 | 876 | 0 | 0,08 / 4,0 / 9,2 % |
| Bluffer à la rivière | 332 | 973 | 0 | 0,07 / 4,2 / 12,0 % |
| Attraper un bluff | 459 | 1 148 | 0 | 0,06 / 3,7 / 11,1 % |
| Choisir la taille | 341 | 1 055 | 0 | 0,11 / 4,3 / 11,5 % |

« Perte déplacée » : de combien la perte affichée d'une action change dans le calcul long. Les grands écarts touchent des actions qui restent des erreurs, dont le coût exact est donc moins sûr que la note.

Le chemin jusque-là, même contrôle à chaque version : 9 puzzles instables sur 1 457 en version 1, 3 sur 2 303 en version 2, 7 sur 3 455 en version 4, aucun sur 3 250 en version 6.

## Scénarios

Un scénario ajouté, la rivière à trois joueurs, hors classement. Aucun retiré : les règles plus sévères écartent les mains douteuses une par une, et aucun scénario ne garde de taux qui justifie de le sortir. Chacun des 21 a donné au moins 10 000 puzzles en version 6, sans aucune faute de cartes, de pot, de tapis, de tailles ou de note. Taux de rejet : [rapport des puzzles](../puzzles/RAPPORT.md#scénarios).

Restent masqués : le flop et la turn à trois joueurs, tout ce qui suit le flop à quatre et plus ([pourquoi](../puzzles/CONFORMITE.md#ce-qui-nest-pas-satisfait)), la bataille de blindes après le flop, le tête-à-tête à 100 bb avant le flop.

## Flops ajoutés

125 : chaque ligne passe de 25 à 50 flops. Le calcul a duré moins de trois heures, sur les six permises. Pire écart à l'équilibre des nouveaux : 0,40 % du pot, pour 0,5 permis. Avec la rivière à trois joueurs, les tables de puzzles pèsent 5,8 Mo. Toutes les tables ensemble : 64,4 Mo sur 100, le plus gros fichier loin des 50 Mo.

## Mains contre le solveur

100 000 mains simulées, 486 344 décisions du bot : jetons conservés, aucune action illégale, aucune fréquence hors de la stratégie. Pire écart, sur 22 mesures par lot de 25 000 mains : 2,2 écarts types. Par type de main et tapis, 646 cas par lot : 3,7 écarts types au pire, pour un seuil de 4,5.

Origine des 486 344 décisions : 38 % solveur (avant le flop), 60 % approximation (calcul en direct arrêté à 700 ms), 1,5 % heuristique, signalée à l'écran.

**Après le flop, les notes ne sont qu'indicatives.** Sur 196 décisions refaites en 6 secondes au lieu de 0,7, un coup donné pour meilleur devenait une erreur dans 19 cas sur 141 au flop, 12 sur 155 à la turn et 7 sur 136 à la rivière. Ces notes disent « plutôt », et n'entrent pas dans les points faibles : seules celles d'avant le flop y entrent.

## Ce qui reste non vérifié

- **Aucun iPad réel** : ni Safari, ni sa mémoire, ni sa vitesse.
- **Les autres flops** : 25 sur 250 ont été résolus de nouveau en 1 000 itérations. Les 225 autres suivent les mêmes règles, sans ce contrôle.
- **Avant le flop à trois joueurs et plus** : aucune solution certifiée n'existe. Les notes de six formats ont été relues dans une stratégie apprise dix fois plus longtemps : une a changé sur 1 662 mains, aucun bon coup n'est devenu une erreur. Les autres formats n'ont pas eu ce contrôle.
- **Le coût exact d'une erreur** à la turn et à la rivière : la note tient, mais le montant peut bouger de plusieurs points de pot.
- **La calibration du « Solveur de table »** déjà publié garde le défaut décrit dans le [rapport des puzzles](../puzzles/RAPPORT.md#défaut-trouvé-pas-corrigé-ailleurs).

## Tout revérifier

Style, types, tests, construction, poids et tests de bout en bout dans Chromium :

```bash
npm run verify
```

Règles, commission et ICM contre les références écrites à part :

```bash
cd solver && cargo test --release --test attaque
```

Gains de turn et de rivière recomptés main par main :

```bash
cd solver && cargo run --release --bin puzzles -- recompter --graines 40
```

10 000 puzzles par scénario :

```bash
cd solver && cargo run --release --bin puzzles -- controler --graines 10000
```

Turns et rivières résolues de nouveau, dix fois plus longtemps :

```bash
cd solver && cargo run --release --bin puzzles -- auditer --graines 300 --fois 10
```

Flops résolus de nouveau, une demi-heure et plus. Les cinq flops neufs sont ceux de `--flops 1 --rang 45` :

```bash
cd solver && cargo run --release --bin puzzles -- auditer --flops 2 --rang 25
```

Notes d'avant le flop, dans une stratégie apprise dix fois plus longtemps :

```bash
cd solver && cargo run --release --bin puzzles -- auditer --avant --id duel-8t,spin-15,spin-25,mtt-10t,sng-10t,cash-100
```

Mêmes puzzles, puis mêmes calculs, en natif et en WebAssembly :

```bash
npm run puzzles:compare
```

```bash
npm run solver:compare
```

100 000 mains contre le bot, quarante-cinq minutes sur un cœur :

```bash
npx tsx scripts/duel-simulation.ts --mains 100000
```

Formats iPad et téléphone dans WebKit, après `npx playwright install webkit` :

```bash
NAVIGATEURS=1 npx playwright test ipad puzzles faiblesses duel --project='iPad Pro 11 webkit' --project='iPad Pro 11 landscape webkit' --project='iPhone 15 webkit' --trace off
```
