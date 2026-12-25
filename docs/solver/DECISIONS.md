# Décisions du solveur de table, 2 à 9 joueurs

Choix faits sans l'utilisateur, l'option la plus sûre à chaque fois. Le solveur à deux joueurs d'origine reste décrit par les ADR 0008 et 0011.

## Cadre

- **`docs/solver/RAPPORT-GTO.md` n'existe pas** dans le dépôt. Le travail suit la demande seule.
- **Branche dédiée `solveur-multi`**, fusionnée dans `main` et publiée le 24 décembre 2026, à la demande de l'utilisateur.
- **Une seule crate, `solver/`, deux cibles** : native pour écrire les tables, `wasm32` pour l'application. La crate existait ; elle est étendue, pas doublée.
- **Aucune dépendance ajoutée**, ni Rust ni JavaScript : aucune licence nouvelle. Le module WebAssembly parle à JavaScript par un tampon de nombres, sans wasm-bindgen.
- **OpenSpiel 2.0.2 (Apache-2.0)** a servi de second avis sur les jeux de Kuhn et de Leduc, hors du dépôt. Aucun code n'en vient.
- **Articles originaux : lus par extraits seulement.** `arxiv.org` et `proceedings.neurips.cc` sont fermés par le réseau de la machine. Des extraits donnés par une recherche web confirment :
  - DCFR ([Brown et Sandholm](https://arxiv.org/abs/1809.04040)) : regrets positifs multipliés par t^α/(t^α+1), négatifs par t^β/(t^β+1), moyenne par (t/(t+1))^γ, avec 1,5, 0 et 2 par défaut. Le code fait cela.
  - Échantillonnage externe ([Lanctot et autres](https://papers.nips.cc/paper_files/paper/2009/hash/00411460f7c92d2124a67ea0f4cb5f85-Abstract.html)) : les cartes et les actions des adversaires sont tirées au sort. La formule exacte de mise à jour n'a pas été relue. Elle est vérifiée par ses effets : valeur de Kuhn, exploitabilité de Leduc, accord avec OpenSpiel.

## Navigateur

- **Pas de version multithread en mémoire partagée.** Elle exige les en-têtes COOP et COEP ; GitHub Pages ne permet aucun en-tête à soi. wasm-bindgen-rayon et la version nightly de Rust ne sont donc pas entrés dans le projet.
- **À la place, une équipe de workers sans mémoire partagée** : chacun a sa copie du module et résout sa part des cartes à venir. Un worker coordinateur, au plus sept aides, jamais plus que le nombre de cœurs. Avec un seul cœur, tout marche dans le coordinateur.
- **SIMD128 partout.** Chromium, Firefox et Safari le savent depuis des années ; il n'y a pas de module de secours.
- **Tables hors du préchargement.** Le service worker garde l'application ; les tables se téléchargent quand une situation les demande, puis restent dans leur propre cache. Une mise à jour de l'application ne les efface pas ; une nouvelle version des tables remplace l'ancienne.
- **WebKit** ne fait pas passer par le service worker les lectures faites dans un worker. Hors ligne, le worker cherche donc lui-même la copie gardée (`src/workers/app-file.ts`).

## Règles

- Tapis trop court pour tout payer : ante individuelle, puis blinde, puis ante de la grosse blinde.
- L'ante de la grosse blinde et l'argent mort vont au pot principal.
- Après un straddle, la relance minimale vaut le montant du straddle.
- Personne ne peut relancer si aucun adversaire ne peut répondre.
- Jetons impairs : un par un, aux premiers gagnants à gauche du bouton.
- Prélèvement réparti selon la taille des pots, l'arrondi sur le pot principal, rien sans flop si l'option est choisie.
- ICM de Malmuth et Harville, calculé par sous-ensembles de joueurs. Éliminés dans la même main : classés par tapis de départ, prix partagé à égalité.
- **Un pot partagé a sa propre valeur en tournoi.** Elle n'est pas la moyenne entre perdre et gagner : avec l'ICM, partager vaut mieux que tirer à pile ou face.
- Plafond du prélèvement : vide, il n'y en a pas ; à zéro, rien n'est prélevé.
- Primes : la part restante est répartie en proportion des tapis. En prime progressive, la moitié est touchée tout de suite, l'autre moitié va sur la tête du gagnant. C'est un modèle, pas une règle officielle.

## Préflop de 3 à 9 joueurs

- **Un arbre à neuf par format et par tapis**, échantillonnage externe. Moins de joueurs : le même arbre, premiers joueurs couchés. Leurs cartes changent un peu les probabilités ; l'écran signale l'écart.
- **Deux joueurs** : les solutions tête-à-tête de l'ADR 0011.
- **Après le flop**, l'arbre s'arrête : chaque main touche son équité, corrigée de ce qu'elle réalise d'habitude selon la position et la profondeur (`tables calibrer`). **Défaut connu** : les tables publiées partent d'une calibration biaisée, qui surestime les mains avec un 4, un 8 ou un roi (44, 88, K8o). `tables calibrer` est corrigé, les tables ne sont pas encore refaites. Détail et commandes : `docs/puzzles/DECISIONS.md`.
- **Tapis suivi par deux joueurs au plus**, trois si le troisième avait déjà misé. Limps gardés.
- **1 % d'actions au hasard** pendant l'apprentissage, sinon les suites rares ne sont jamais apprises.
- **Exploitabilité « non mesurée ».** Une réponse apprise contre la table ne gagne rien, mais c'est une borne basse : elle ne prouve pas que la table est bonne.
- Dix-huit tables : cash 40, 100 et 200 bb ; tournoi 10, 15, 20, 30, 50 et 100 ; sit and go 10, 15 et 25 ; spin 10, 15 et 25 ; primes 20 ; primes progressives 20 et 40.
- **Un tapis court se lit au montant le plus proche de l'arbre**, jamais comme le tapis entier de la table. Miser plus que ce que chacun peut suivre se lit comme le plus grand tapis adverse.
- **Une seule table par coup.** Après le flop, elle est choisie sur le deuxième plus grand tapis encore là, qui que ce soit qui parle : deux questions sur le même coup partent des mêmes ranges.
- Tapis plus de deux fois plus grand ou plus petit que toute table, ou straddle : règles d'équité, « Heuristique ».

## Flop à deux

- **Flops résolus d'avance avec 8 turns et 4 rivières**, 60 tours. Mises de 33 et 75 % au flop, relance de 60 %, 75 % ensuite, tapis au-delà des deux tiers. Le joueur hors de position ne mise pas dans le relanceur.
- **1 755 flops par situation**, tous les flops à une permutation des couleurs près. Ils sont tirés dans le désordre : un calcul interrompu couvre déjà tous les genres de flops.
- **Un octet par fréquence**, par pas de 5 %. Une main cent fois plus rare que la plus fréquente est notée absente.
- **Situation la plus proche**, sinon rien : au plus 35 % d'écart sur le rapport du tapis au pot, 35 % de masse différente entre les ranges, 40 % sur les mises. Au-delà, le flop se calcule en direct et l'écran montre un écart à l'équilibre élevé.
- **Pas de table en tournoi avec prix** : un pot ne vaut plus ses jetons.

## Turn et rivière à deux

- DCFR en 32 bits, exposants 1,5, 0 et 2. Les flops entiers gardent 16 bits et un poids de 3 sur la moyenne, pour la mémoire.
- **« Résolu » seulement** si toutes les cartes et toutes les rues restantes sont comptées et si l'écart ne dépasse pas 1 % du pot. Tout le reste est « Approximation ».
- **Repli au turn**, dans l'ordre : arbre complet, arbre plus petit, 24 puis 12 puis 6 rivières tirées au sort, et seulement ensuite pas de mise à la rivière. Le choix vient de la mémoire de l'arbre et de la vitesse mesurée sur l'appareil. Plafond de 300 Mo.
- **Supprimer les mises à la rivière coûte cher.** Mesuré avec `cargo run --release --example turn -- 6` : les décisions de turn du calcul allégé sont imposées à un calcul complet. Perte par joueur, en part du pot, moyenne sur six tableaux :

  | Calcul allégé | 12 tours | 25 tours | 50 tours | 100 tours |
  |---|---|---|---|---|
  | Deux mises, toutes les rivières | 8,89 % | 2,63 % | 0,49 % | 0,00 % |
  | Deux mises, 24 rivières | 8,94 % | 2,71 % | 0,59 % | 0,08 % |
  | Une mise, 12 rivières | 8,48 % | 1,99 % | 0,65 % | 0,30 % |
  | Une mise, 6 rivières | 8,72 % | 2,66 % | 1,58 % | 1,37 % |
  | Deux mises, sans mise à la rivière | 6,21 % | 4,46 % | 4,66 % | 4,84 % |

  La demande nommait la résolution limitée en profondeur. Elle reste, mais en dernier recours, quand l'appareil est trop lent pour une vingtaine de tours.
- **Les écarts se suivent de rue en rue.** Une rivière « Résolue » l'est pour des ranges données. Si elles viennent de règles ou d'un calcul sans garantie, l'écran dit « ranges estimées ».
- **Le jeu du flop en direct suit la vitesse de l'appareil**, mesurée par un court essai à la première question. Il garde assez de cartes pour faire 24 tours, pas plus. Perte mesurée sur trois flops par `cargo run --release --example seconde` : 2,02 % du pot avec 8 turns, 3 rivières et 20 tours ; 10,57 % avec les mêmes cartes et 10 tours ; 3,50 % avec 3 turns, 2 rivières et 27 tours, pour trois fois moins de travail que le premier.
- **La mise vraiment jouée remplace la taille la plus proche** dans l'arbre.
- Des actions sur une rue dont la carte manque attendent : le coup s'arrête à la carte à donner.
- Les mains qui pèsent moins de 1 % de la plus fréquente sortent du calcul en direct.

## Trois joueurs et plus

- **Trois joueurs** : une seule rue, 48 groupes de mains, puis abattage. Toujours « Approximation sans garantie », exploitabilité « non mesurée ».
- **Quatre à neuf** : équité tirée au sort contre les ranges, puis des seuils. Toujours « Heuristique ».
- **Cartes des joueurs couchés** : prises en compte dans les tables préflop, où toutes les mains sont distribuées ; ignorées ensuite, et l'écran le dit.
- **Geste que le calcul ne joue presque jamais** : la range serait vide. Elle reste celle d'avant et l'écran le signale.
- Relance à tapis contre un joueur plus court : l'écran montre le montant permis, soit tout son tapis. Le surplus revient.

## Tests

- Firefox et WebKit ont leur commande à part, `npm run e2e:navigateurs`. `verify` ne demande que Chromium, comme avant.
- Le réglage de Chromium qui ralentit le processeur ne touche que le fil de la page, pas les workers (vérifié). `bench:table --bride` arrête donc le processus trois quarts du temps, et affiche le ralentissement obtenu.
