# Bibliothèque de ranges

Demande du 29 décembre 2026 : la section des ranges doit offrir une bibliothèque déjà remplie, comme un solveur commercial, sans rien peindre ni attendre. Branche `nuit` seulement, jamais `main`. Aucune question à poser : trancher, noter ici, continuer.

**État** : terminé le 1er janvier 2027, poussé sur `nuit`. Ni fusionné, ni publié : c'est à l'utilisateur de le demander.

## Rappel de la demande

- Données d'abord : audit des tables préflop, critères de qualité mesurables fixés avant de recalculer, tous les formats (cash, tournoi, sit and go, spin, primes), profondeurs courantes, 2 à 9 joueurs, open, call, limp, 3-bet, 4-bet, tapis ; puis le plus possible de situations de flop. Une situation non fiable est signalée à l'écran. Aucune range inventée, lissée à la main ou recopiée.
- Écran : format, tapis, joueurs ; ligne construite position par position ; retour en un geste ; grille 13×13 avec fréquences mixtes ; totaux par action en fréquence et combinaisons ; détail d'une main avec EV ; affichage stratégie, EV ou range d'arrivée ; flop pour les situations couvertes, sinon calcul en direct ; « Mes ranges » garde sa place, avec copie et comparaison ; utilisable au pouce à 360 × 740.
- Contraintes : plus de plafond de 100 Mo ; 100 Mo par fichier, 1 Go pour le site ; tables chargées à la demande ; autres budgets inchangés ; pas de service payant ni de GitHub Actions ; ne rien casser ailleurs.
- Fini quand : chaque format ouvre une range à chaque position ; chaque table respecte les critères ou est signalée ; `npm run verify` vert avec tests de navigation et de lecture ; captures regardées ; rapport final sur cette page.

## Rapport final

Écrit le 1er janvier 2027.

### Ce que contient la bibliothèque

158 tables, 190 009 décisions, 72 Mo, chargées une situation à la fois. Chaque décision donne la fréquence et l'EV de chaque action pour les 169 types de mains.

| Format | Tables | Joueurs | Tapis en grosses blindes |
| --- | --- | --- | --- |
| Cash | 18 | 2 à 9 | 20, 30, 40, 50, 60, 75, 100, 150, 200 |
| Tournoi | 26 | 2 à 9 | 8, 10, 12, 15, 20, 25, 30, 35, 40, 50, 60, 80, 100 |
| Sit and go | 42 | 3 à 9 | 8, 10, 12, 15, 20, 25 |
| Spin | 16 | 2 et 3 | 6, 8, 10, 12, 15, 18, 20, 25 |
| Prime progressive | 28 | 2, 3, 6 et 9 | 10, 15, 20, 25, 30, 40, 60 |
| Knockout | 28 | 2, 3, 6 et 9 | 10, 15, 20, 25, 30, 40, 60 |

En cash et en tournoi, de 3 à 8 joueurs, l'écran lit la table à neuf dont les premières places se sont couchées : sans prix ni prime, c'est le même coup.

### Mesures de qualité

Calculées dans le modèle : ses tailles de mise, ses flops échantillonnés. L'exploitabilité est une estimation, encadrée par deux lots de flops neufs.

| Format | Exploitabilité, médiane | Exploitabilité, pire table | Haut de l'encadrement, pire table | Stabilité, médiane | Tables signalées |
| --- | --- | --- | --- | --- | --- |
| Cash | 0,008 bb | 0,015 bb | 0,024 bb | 1,1 point | 4 |
| Tournoi | 0,008 bb | 0,019 bb | 0,037 bb | 1,1 point | 2 |
| Sit and go | 0,002 bb | 0,006 bb | 0,007 bb | 0,5 point | 3 |
| Spin | 0,003 bb | 0,010 bb | 0,011 bb | 1,5 point | 3 |
| Prime progressive | 0,007 bb | 0,019 bb | 0,030 bb | 1,0 point | 1 |
| Knockout | 0,007 bb | 0,019 bb | 0,031 bb | 1,0 point | 2 |

- Les 158 tables sont sous 0,02 bb au milieu de l'encadrement. Pour 13 d'entre elles, toutes à 60 bb et plus, le haut de l'encadrement dépasse ce seuil : l'écart réel peut le dépasser aussi.
- 143 tables passent tous les critères. 15 sont signalées à l'écran : 12 pour la stabilité, toutes à 2 ou 3 joueurs (`cash-2-30`, `-50`, `-60`, `-200`, `mtt-2-20`, `-30`, `spin-2-25`, `spin-3-20`, `-25`, `pko-2-30`, `ko-2-40`, `ko-3-60`), et 3 pour les as sur des lignes très rares (`sng-4-10`, `sng-5-8`, `sng-5-10`).
- Les ouvertures s'élargissent jusqu'au bouton dans toutes les tables, et aucune ne saute d'une profondeur à l'autre.

Contrôle indépendant, à deux joueurs : première décision du bouton, comparée à l'ancien calcul du projet (`src/strategy/data/preflop/tete-a-tete-*.json`), fait avec un autre programme et sans commission.

| Table | Mains couchées, bibliothèque | Mains couchées, ancien calcul | Mains dont le choix de se coucher diffère |
| --- | --- | --- | --- |
| Spin 15 bb (sans commission) | 1,6 % | 7,3 % | 4,0 % |
| Spin 20 bb (sans commission) | 4,2 % | 5,6 % | 2,6 % |
| Cash 40 bb | 14,1 % | 7,8 % | 6,6 % |
| Cash 100 bb | 11,0 % | 10,2 % | 4,3 % |
| Cash 200 bb | 10,3 % | 10,6 % | 4,8 % |

En cash, la commission fait coucher et relancer un peu plus, entrer sans relancer un peu moins. L'ancien calcul annonce lui-même une exploitabilité de 0,11 à 0,23 bb, dix fois celle de la bibliothèque : il contrôle l'ordre de grandeur, pas la finesse.

### Flops résolus d'avance

60 situations nouvelles, en plus des 5 d'avant. Chacune couvre les 1 755 flops distincts. La liste, avec les ranges de départ, est dans `solver/data/flops.txt`.

| Format | Situations | Écart au jeu parfait, médiane | Écart, pire situation | Poids |
| --- | --- | --- | --- | --- |
| Cash | 24 | 1,2 % du pot | 3,2 % (`cash-2-150-btnc-bbc`) | 261 Mo |
| Tournoi | 32 | 0,7 % | 2,5 % (`mtt-2-80-btnc-bbc`) | 311 Mo |
| Spin | 4 | 0,8 % | 1,3 % (`spin-3-20-sbc-bbc`) | 52 Mo |
| Situations d'avant | 5 | 1,1 % | 1,5 % (`blindes-100`) | 43 Mo |

- Écart moyen sur les 1 755 flops, dans le jeu réduit : deux tailles de mise au flop, une ensuite, turns et rivières échantillonnés. L'écran l'affiche avec chaque réponse.
- **Les 60 situations couvrent 90,1 % des coups à deux** de la bibliothèque en cash (2, 6 et 9 joueurs), tournoi (2, 6 et 9) et spin à 3, chaque ligne pesant sa probabilité. « Couvert » veut dire : même dernier relanceur, profondeur proche, ranges différentes de 35 % au plus (`FLOP_LIMITS`). Ce n'est donc pas toujours la situation exacte : l'écran affiche l'écart. Une ligne ouverte par UTG à neuf joueurs, par exemple, peut lire une table à six, avec 27 à 34 % d'écart.
- Ailleurs, l'écran calcule en direct. Le turn et la rivière se calculent toujours en direct.
- Contrôle dans le navigateur : chacune des 60 lignes s'ouvre sur sa propre table, avec 0 à 2 % d'écart de ranges. Ce contrôle a trouvé deux défauts, corrigés : l'écart affiché comptait les mains que le tableau rend impossibles, et un arrondi donnait une fréquence de -6 milliardièmes.

### Poids et budgets

| Mesure | Résultat | Limite |
| --- | --- | --- |
| Site publié | 762,8 Mo | 1 000 Mo |
| Plus gros fichier | 3,0 Mo | 100 Mo |
| JavaScript initial (gzip) | 87,4 Ko | 130 Ko |
| JavaScript et CSS, total (gzip) | 341,4 Ko | 400 Ko |
| Première visite, sans les tables | 2,2 Mo | 10 Mo |

Rien n'est resté hors ligne faute de place. Une ligne ne charge que ses fichiers.

### Vérifications

Le 1er janvier 2027, sur `9386f77`, machine libre.

| Contrôle | Résultat |
| --- | --- |
| `npm run verify` : lint, format, types, tests, build, budgets, 341 tests de navigateur, tests Rust | PASS, 8 min 37 s |
| `npm run solver:compare`, natif contre WebAssembly | PASS |
| Les 298 choix format, joueurs et tapis s'ouvrent sans erreur | PASS |
| Les 60 lignes de flop lisent leur propre table | PASS |
| Captures à 360 × 740 et 1440 × 900, clair et sombre, bibliothèque et flop ; turn en sombre | Regardées |
| Firefox et WebKit, vrai téléphone | NOT RUN |

Un premier passage avait trouvé deux défauts, corrigés avec un test chacun :

- Hors ligne, une situation proche mais jamais téléchargée bloquait une main contre le solveur. Le flop se calcule maintenant en direct, étiqueté « Approximation ».
- À neuf joueurs et 360 px de large, « UTG+1 couché » sortait de l'écran d'un pixel.

### Ce qui reste en dessous d'un solveur commercial

- Une seule taille par relance. Un solveur commercial en propose plusieurs, surtout à tapis profond.
- Un seul suiveur en plus de la grosse blinde, et pas d'entrée sans relancer à plus de trois joueurs, sauf à la petite blinde.
- Flops à trois joueurs et plus : valeur estimée, pas résolue. Une décision où ils pèsent plus de 30 % est signalée.
- À quatre joueurs et plus à tapis, la part de chacun est approchée.
- Les cartes des joueurs couchés ne changent pas celles des autres.
- À deux et trois joueurs, beaucoup de mains ont deux actions de même valeur : le dosage affiché est un équilibre parmi d'autres.
- Primes : une seule hypothèse, le quart du tapis en knockout et la moitié en prime progressive. Sit and go : une seule répartition des prix.
- Flops résolus d'avance en cash, tournoi et spin seulement, avec deux tailles au flop et une au turn et à la rivière. Ailleurs, l'écran propose le calcul en direct.
- Au-delà de deux joueurs, un équilibre ne garantit rien à celui qui le joue seul.

## Plan

1. Nouveau calcul préflop « par vecteurs » (`solver/src/vector.rs`) : les 169 mains de chaque place à chaque passage, sans tirage au sort. Il rend des EV pour chaque action et mesure l'exploitabilité dans son modèle.
2. Valeur des flops à deux : résolue avec notre solveur sur de vrais flops, avec les ranges de la ligne, au lieu d'une correction générale.
3. Critères, calcul de toutes les tables, fichiers, budgets.
4. Écran, tests, captures.
5. Couverture des flops, en tâche de fond.
6. Rapport final, `npm run verify`, suppression de la tâche planifiée.

## Audit des tables d'avant

Tables `preflop-*.tab` publiées, calculées le 24 décembre par échantillonnage (`ring.rs`) :

- 18 tables : cash 9 joueurs à 40, 100 et 200 bb ; tournoi 9 joueurs de 10 à 100 bb ; sit and go 9 joueurs à 10, 15 et 25 bb ; spin 3 joueurs à 10, 15 et 25 bb ; primes 9 joueurs à 20 et 40 bb. Deux joueurs : 8 solutions à part, sans ante ni commission.
- Aucune EV, aucun nombre de visites, exploitabilité non mesurée.
- Valeur des flops fausse : 44, 88 et K8o surestimées ([erreur connue](../puzzles/DECISIONS.md)). La correction existe, les tables n'avaient pas été refaites.
- Entrer sans relancer : 9 à 17 % des mains en début de parole. C'est un artefact : le modèle ne joue pas le flop, donc il ignore l'avantage de la relance. Avec de vrais flops, cette part baisse à chaque passe.

Elles restent en place pour « Solveur de table ». La bibliothèque part de calculs neufs.

## Critères de qualité

Fixés avant le calcul. Une table hors critère est signalée sur l'écran, une décision aussi.

| Critère | Mesure | Seuil |
| --- | --- | --- |
| Exploitabilité dans le modèle | Gain d'une place qui répondrait parfaitement aux autres, la pire place, milieu de l'encadrement | 0,02 bb par main |
| Stabilité | Deux calculs sur des flops différents : plus grand écart de fréquence d'une action, moyenne des décisions atteintes plus d'une fois sur 1 000 | 3 points pour la table, 8 pour une décision |
| As | Fréquence où AA se couche, décisions atteintes plus d'une fois sur 100 000, si les as y arrivent | 1 % |
| Ouverture | Part de mains jouées, place après place jusqu'au bouton | ne baisse jamais de plus d'un point |
| Valeur estimée | Part des coups qui finissent sur un flop non résolu (trois joueurs et plus, ou ligne rare) | 30 % pour une décision |
| Décision rare | Probabilité d'arriver là | une fois sur 100 000 |
| Équilibre des gains | Somme des gains de toutes les places, divisée par leur nombre, formats sans commission ni prix | 0,02 bb |
| EV | Présente pour chaque action et chaque main | toutes |

## Décisions

- **Un nouveau calcul, sans tirage au sort des mains** (`vector.rs`). L'ancien laissait du bruit et ne savait pas mesurer son écart. Celui-ci converge à moins de 0,002 bb en trois secondes à trois joueurs.
- **Flops à deux résolus ligne par ligne** (`leaves.rs`), avec les ranges de la ligne. C'est ce qui donne sa vraie valeur à l'initiative et à la position.
- **Un petit réseau prédit la valeur d'un flop** (`flop_value.rs`, `apprentissage/valeurs.py`, `data/valeurs.bin`). Mesurer chaque ligne de chaque table sur quelques dizaines de flops laissait trop de bruit : le calcul choisissait les actions que le hasard surestimait, et une place gagnait encore 0,06 à 0,17 bb en déviant (cash, neuf joueurs, 100 bb). Le réseau apprend sur nos seules résolutions, tirées de tables de tous formats, de 2 à 9 joueurs et de 5 à 220 bb. Il voit les deux ranges, le rapport tapis sur pot, l'initiative, la commission et ce que vaut un jeton en tournoi. Une table converge alors en quelques secondes à trois joueurs.
- **La valeur suit la stratégie moyenne**, celle qu'on publie, et non celle d'une itération, qui oscille.
- **De vrais flops corrigent ensuite le réseau, ligne par ligne**, dans chaque table. Les flops d'une ligne sont tirés par genre : leur moyenne varie deux fois moins que celle de flops au hasard. La mesure se refait cinq fois pendant le calcul, entre deux reprises de l'apprentissage : une seule vieillit dès que les ranges bougent, et la multiplier par 16 n'y change rien.
- **Chaque flop mesuré est résolu finement** (12 turns, 6 rivières), depuis le 30 décembre à midi. Avant, un calcul dix fois plus rapide en mesurait dix fois plus, et un flop sur dix, résolu des deux façons, corrigeait son biais (1 à 3 % du pot). Cette correction portait à elle seule l'essentiel du hasard qui restait. À temps de calcul égal, la nouvelle mesure a cinq fois moins de variance sur la range entière (`examples/temoin.rs`).
- **L'équité ôte la moitié du hasard des flops.** Une main gagne d'autant plus au-delà de son équité que le flop lui en donne, d'environ 1,3 fois. Or on connaît son équité moyenne sur tous les flops : ce que les flops tirés donnent de trop ou de moins se retire. L'écart type d'un flop passe de 3,3 à 2,0 % du pot pour une range, de 31 à 21 % pour une main. La pente se règle sur chaque ligne.
- **Le lissage entre mains voisines respecte la moyenne mesurée.** Avant, il déplaçait la valeur de la range entière de 0,9 % du pot, vers le réseau du calcul en cours : les deux calculs indépendants ne pouvaient pas se rejoindre. Erreur, contrôlée sur des flops neufs (spin 3 joueurs 15 bb, 400 flops) : réseau seul 3,0 % du pot pour la range et 3,8 % par main ; réseau et mesures 0,2 et 1,0 %.
- **Effet de ces trois points**, stabilité avant puis après : spin 2 joueurs 25 bb, 0,079 puis 0,020 ; spin 3 joueurs 25 bb, 0,054 puis 0,022 ; cash 2 joueurs 100 bb, 0,032 puis 0,024 ; tournoi 2 joueurs 20 bb, 0,043 puis 0,025.
- **Une ligne rare n'est pas mesurée à chaque passe**, une fois sur trois en moyenne, et garde ses mesures d'avant. Le tournoi à 9 joueurs prenait 40 minutes, dont l'essentiel pour des lignes qui ne pèsent rien.
- **Hésitation de 0,5 % du pot** (`DOUBT`, `vector.rs`) : une main dont deux actions se valent à peu près joue les deux. Même règle partout, sans retouche d'aucune range. Sans elle, le calcul bascule d'une action à l'autre et ne se fixe pas. Elle ne coûte rien de mesurable : l'écart reste entre 0,002 et 0,010 bb dans le modèle.
- **Chaque table est calculée deux fois**, avec deux réseaux appris sur des exemples différents et des flops différents ; leur écart mesure la stabilité. Un troisième calcul part de leur moyenne et c'est lui qu'on publie.
- **Exploitabilité encadrée par deux lots de flops neufs** (`bounds`, `library.rs`). Chercher la meilleure réponse et la noter sur les mêmes flops prend le hasard pour un gain. Cash 9 joueurs 100 bb : 0,049 bb sur un lot de 4 200 flops, mais la même réponse, notée sur un autre lot, ne gagne rien (−0,02 à 0). La vraie valeur est entre les deux ; le critère de 0,02 bb s'applique au milieu (mesure changée le 30 décembre, seuil inchangé), et l'écran donne les deux bornes. L'EV publiée vient de toutes les mesures réunies.
- **Peu de cartes à venir faussent la valeur** : 5 turns et 2 rivières donnent 6,0 % du pot d'avantage à la position, 20 turns et 10 rivières 8,5 %. Une ligne d'exemple sur trois est aussi résolue en fin sur un flop, et une seconde partie du réseau apprend la différence.
- **Entrer sans relancer : petite blinde, et bouton à deux ou trois joueurs.** Ailleurs, la valeur d'un pot limpé à plusieurs reste une estimation, et elle pousse à trop limper. Essai à six joueurs, sit and go à 15 bb : le premier à parler limpe 11 % des mains et n'en relance que 4 %. Écarté.
- **Tapis à trois** : deux adversaires se prennent aussi des cartes l'un à l'autre. Sans en tenir compte, les trois parts ne faisaient que 93 à 97 % du pot. Corrigé avec le compte exact des paires de mains.
- **Deux joueurs avec la même main** : la table des équités à trois ne tirait qu'une main par type, donc AK contre AK contre QQ n'était jamais mesuré et comptait pour zéro. Trouvé le 29 décembre au soir par le contrôle des as ; table d'équités refaite, toutes les ranges recalculées.
- **Un seul suiveur**, plus la grosse blinde. Suivre une relance derrière un suiveur, ou suivre une sur-relance sans avoir misé, n'est pas proposé.
- **Tout le monde peut suivre un tapis.** L'arbre ne laissait qu'à deux joueurs le droit de suivre ; le suivant n'avait plus que « se coucher », même avec deux as. Vu le 30 décembre par le contrôle des as sur le tournoi à 9 joueurs, 20 bb (as couchés à 100 % sur des lignes jouées une fois sur 3 600 à 100 000). Limite levée pour la bibliothèque, 18 % de calcul en plus ; les tables de puzzles gardent leur arbre. À quatre joueurs et plus à tapis, la part de chacun vient de ses équités contre chaque adversaire, pas d'un compte exact.
- **De 4 à 8 joueurs en cash et en tournoi : table de neuf, premières places couchées.** Sans prix ni prime, c'est le même coup. En sit and go et avec primes, le nombre de joueurs change la valeur des jetons : tables à part.
- **EV comptée par rapport à abandonner le coup** : se coucher vaut toujours 0.

## Essais écartés

- Résoudre à fond, mesurer les flops, recommencer à neuf : les ranges sautent d'un extrême à l'autre.
- Vingt à quarante passes de mesures avec le regret gardé : les mélanges sont bons, mais l'écart reste trop grand aux tables profondes.
- Mettre en commun les mesures des lignes semblables d'une même table : mieux que rien, remplacé par le réseau.
- Ajuster les fréquences après coup à la dernière valeur connue des flops : l'écart passe de 0,008 à 0,088 bb.
- Oublier plus vite la stratégie d'avant chaque mesure : les deux calculs se rejoignent, mais au mauvais endroit (tournoi 2 joueurs 20 bb : stabilité 0,022, écart 0,039 bb au lieu de 0,008). La mémoire longue amortit la réponse à chaque mesure.
- Donner au réseau les ranges de l'itération en cours : le calcul ne se fixe pas.

### Effacer les regrets du début (30 décembre, 22 h 30 UTC)

Dans le sit and go à 4 joueurs 15 bb, les as se couchaient à 5,6 % sur une relance, un tapis et un suiveur. Suivi itération par itération : vers la 20e, face à des ranges encore au hasard, se coucher paraît bon et accumule un gros regret ; la ligne devient ensuite rare, et les nouveaux regrets, bien plus petits, mettent des centaines d'itérations à l'effacer. Ces regrets sont maintenant divisés par dix aux itérations 30, 60, 120… jusqu'à la moitié de la première phase (`Field::fade`, `START`).

| Essai, 400 flops | Avant | Après |
| --- | --- | --- |
| Sit and go 4 joueurs 15 bb, as couchés | 0,063 (0,022 avec quatre fois plus d'itérations) | 0,001 |
| Tournoi 9 joueurs 20 bb, écart | 0,007 à 0,009 | 0,009 |
| Knockout 3 joueurs 20 bb, écart (200 flops) | 0,192 dans la table finie | 0,002 |
| Primes 6 joueurs 20 bb, écart | 0,014 (0,041 dans la table finie) | 0,025 |

Primes à 6 joueurs : la petite relance n'est presque jamais jouée, sa range tient en quelques mains et sa valeur saute d'une mesure à l'autre. Quinze passes au lieu de cinq, avec deux fois plus de flops : 0,009.

Knockout 3 joueurs, suite (23 h 40 UTC) : la table finie avec l'effacement restait à 0,070 bb. L'essai gardait des phases courtes (450 puis 100 itérations), la table des longues (3000 puis 800) : entre deux mesures, les ranges de la petite relance s'éloignaient de celles qu'on avait mesurées. À 900 flops, phases courtes : 0,0024 avec cinq passes, 0,0018 avec quinze. Primes et knockout à trois joueurs et plus : phases courtes et quinze passes (`plan`). Les trois tables à refaire le sont avec ce réglage ; `ko-6-20`, `ko-9-20`, `pko-3-20` et `pko-9-20` passaient déjà les critères.

Primes 6 joueurs, suite (31 décembre, 0 h 40 UTC) : 0,026 bb avec quinze passes dans la table, 0,005 dans un essai au même réglage et à d'autres flops. Pour beaucoup de mains, relancer à 2,1 bb et mettre tapis se valent presque ; l'écart final dépend du moment où le calcul s'arrête. Règle : si le contrôle final dépasse 0,02 bb, le calcul reprend une demi-série de passes et se fait contrôler sur des flops neufs, trois fois au plus (`WANTED`, `AGAIN` dans `library.rs`). Au-delà, la table reste signalée. S'arrêter au premier contrôle réussi le favorise un peu ; l'encadrement par deux lots, qui s'accordent à 0,0005 près ici, borne ce biais.

Tables refaites (31 décembre, 1 h 35 UTC) : primes 6 joueurs 20 bb, de 0,026 à 0,003 bb, avec une reprise (4 198 flops au lieu de 2 924) ; knockout 3 joueurs 20 bb, de 0,070 à 0,008 bb, sans reprise, par les phases courtes seules.

Les tables finies avant 22 h 30 UTC ont l'ancien réglage ; seules `ko-3-20`, `sng-4-15` et `pko-6-20` sont refaites, les autres passent ces critères ou ne dépassent que la stabilité.

As couchés en sit and go, 10 bb (31 décembre, 4 h 30 UTC). Deux causes distinctes :

- **Le critère se trompait.** À quatre joueurs, tapis, suivi, suivi : le dernier suiveur ne garde que deux as (0,46 % des mains). Avec les deux autres as, payer donne au mieux un pot partagé, à une place de l'argent : -1,3 bb, contre 0 en se couchant. Le critère ignore désormais les as couchés si les trois conditions sont réunies : plusieurs places payées, trois adversaires à tapis, aucune action meilleure que se coucher (`checks`, `library.rs`). Le seuil de 1 % ne bouge pas, et tout le reste compte comme avant.
- **Un reste de calcul.** À cinq joueurs, des as se couchent à 2,3 % là où payer rapporte 0,8 bb. Phases portées de 450 et 100 à 3000 et 800 itérations à quatre et cinq joueurs, comme à trois, jusqu'à 30 bb et hors primes : l'arbre y est petit. Anciennes versions dans `target/anciennes/iterations`.

Refaites (31 décembre, 6 h 15 UTC) : `sng-4-10` passe de 5,4 % à 0,01 % et tous les critères sont bons. `sng-5-10` passe de 2,3 % à 1,07 %, juste au-dessus de 1 % : elle reste signalée, le seuil ne bouge pas. Le reste vient d'un tapis, couché, suivi, suivi : une ligne jouée une fois sur 62 000, où payer rapporte 0,8 bb. L'écart au jeu parfait baisse aussi : 0,0008 bb à cinq joueurs, 0,0011 à quatre (0,0016 avant). Les phases longues sont gardées ; pas de nouvelle relance pour cette table.

Recalculées avec le solveur de flop corrigé (31 décembre, 17 h UTC), ces tables sont signalées pour les as, sur des lignes très rares, sans relance :

- `sng-4-10`, 0,86 : relance, tapis, suivi (une fois sur 70 000). Payer avec les as y rapporte 0,01 bb, se coucher 0 : les deux se valent. Sur la même ligne, le premier relanceur couche les as à 28 % alors que payer rapporte 0,48 bb ; là, c'est un reste de calcul.
- `sng-5-10`, 0,017 : tapis, suivi, suivi (une fois sur 85 000). Payer rapporte 0,01 bb.
- `sng-5-8`, 0,0108 : après un tapis suivi deux fois (une fois sur 13 000 au plus), les as se couchent à 1 % alors que payer rapporte 0,69 bb. Un reste de calcul, à peine au-dessus du seuil.

`pko-2-30` (0,0375) et `ko-2-40` (0,0325) dépassent la stabilité, fixée à 0,03, comme d'autres tables à deux joueurs (ADR 0013). Elles restent signalées.

## Erreur du solveur de flop avec prix ou primes (31 décembre, 9 h 20 UTC)

Vu par le critère d'ouverture sur `ko-9-30`, puis en comparant les profondeurs : à 30 bb le bouton n'ouvrait que 8 % des mains, contre 37 % à 20 bb. Trois causes.

- **Un vrai bug, dans `River::evaluate` (`solve.rs`).** Le tableau des mains à égalité n'était pas remis à zéro d'une rivière à l'autre. Il ne sert qu'avec des prix ou des primes. Une prime de 1 bb suffisait à donner au premier à parler tout le pot (1,00 au lieu de 0,44) et un écart à l'équilibre de 0,80 pot ; corrigé, 0,44 et 0,0009. Test : `a_small_bounty_barely_changes_a_flop`, qui échoue sans la correction.
- **Pas de tapis d'entrée au-delà de 25 bb.** Il est proposé jusqu'à 40 bb dans les formats à primes (`Config::shove`). Ailleurs, rien ne change.
- **Une prime trop forte** : autant que le tapis, soit le tout début d'un tournoi. Elle correspond maintenant à un joueur sur quatre encore en jeu : un quart du tapis en knockout, un demi en prime progressive (`Entry::prize`). L'écran l'indique.

Ce que cela touche :

| Quoi | Touché ? |
| --- | --- |
| Tables sit and go, primes, knockout de la bibliothèque (30) | Oui. Retirées, à refaire ; anciennes versions dans `target/anciennes/egalites` |
| Exemples du réseau pour ces formats (231 sur 691) | Oui. Refaits, puis réseau réappris |
| Tables cash, tournoi, spin | Non : ni prix ni prime. Leur valeur vient de flops sans ce défaut |
| Tables de flops publiées, puzzles | Non : ils ne passent pas par ce calcul |
| Solveur en direct de l'application, après le flop, avec prix ou primes | Oui. Corrigé sur `nuit` (`solver.wasm`), et en ligne depuis 11 h 05 UTC à la demande de l'utilisateur : `main` plus cette seule correction (`1819319`, rattaché à `nuit`). `main` ne l'a pas encore |

Après correction (11 h 20 UTC), réseau réappris sur 570 tables d'exemples, dont 110 refaites :

| Table | Bouton avant | Bouton après | Écart | Stabilité |
| --- | --- | --- | --- | --- |
| `pko-6-30` | 7,2 % des mains | 49 % : relance 47 %, tapis 2 % | 0,007 bb | 0,010 |
| `sng-9-15` | 30,3 % : relance 27,8 %, tapis 2,5 % | 29,7 % : relance 21,6 %, tapis 8,1 % | 0,003 bb | 0,005 |

Leçon : l'écart au jeu parfait ne voyait rien, car il était mesuré avec les mêmes flops faux. Contrôle ajouté à faire sur chaque lot : comparer les ouvertures d'une profondeur à l'autre dans un même format.

`tests/unit/range-library.test.ts` échoue tant que les trois formats n'ont aucune table : c'est voulu, le test ne change pas.

## Relecture de l'écran, 31 décembre

Captures à 360 × 740 et 1440 × 900, thèmes sombre et clair, avec 28 tables. Corrigé : le nom d'une main posé sur deux couleurs (le halo prévu était rejeté par le navigateur), l'avertissement écrit deux fois quand la table et la décision le portent, l'introduction qui repoussait la grille sur téléphone, un tutoiement, et les noms lus par un lecteur d'écran. Tests de navigateur sur site reconstruit : `ranges`, `etudier`, `accessibilite`, `styles`, `largeurs`, 165 réussis. Penser à `npm run build` avant `npx playwright test` : il sert `dist`.

`npm run verify` : à lancer quand la file de calculs est finie. Machine chargée (31 décembre, 3 h 30 UTC), 680 tests unitaires sur 682 passent ; `duel` (relecture à la rivière) et `study` (coups au hasard, 60 s dépassées) échouent, puis passent lancés à part. `solver:compare` passe.

## Relancer un calcul

- Une table : `ranges -- calculer` puis `npm run ranges:pack` (`CLAUDE.md`). `--effort 3` aide une table dont l'écart dépasse 0,02 bb, pas une table instable.
- **Ne pas refaire les tables signalées pour la stabilité avec plus de flops.** Essai du 30 décembre sur le spin 2 joueurs 25 bb, trois fois plus de flops : l'écart au jeu parfait passe de 0,015 à 0,010 bb, mais la stabilité de 0,046 à 0,071 (limite 0,03). À la petite blinde, 78 % des mains mélangent plusieurs actions, et pour 45 % d'entre elles suivre et relancer à 2,1 bb valent la même chose à 0,02 bb près : deux calculs justes choisissent des dosages différents. Le critère ne bouge pas.
- Le réseau : 689 tables d'exemples suffisent, les mesures de chaque table corrigent le reste. Pour le refaire : `valeurs exemples --graine 1000 --tables 1000`, puis `python3 apprentissage/valeurs.py` (demande `pip install jax optax`).
- Les flops : depuis `solver/`, `--bin tables -- flop --liste data/flops.txt --id <nom>`, puis `npm run tables:pack`. Un fichier fini n'est jamais refait. Compter 5 à 30 minutes par situation sur 4 cœurs, jusqu'à 70 pour un pot sans relance à deux joueurs.
- Plus de flops : `npx tsx scripts/couverture-flops.ts 80 <noms déjà résolus>`. Mesuré avec 133 tables, 30 situations couvrent 75 % des coups, 60 en couvrent 91 %, 90 en couvrent 96 %. À environ 10 Mo par situation, il reste de la place pour une vingtaine avant 1 Go.
- Les noms suivent les places de la table lue : `mtt-9-60-utg250-coc` est une ligne à **six** joueurs, son « UTG » est la quatrième place à neuf.

## Suite possible

- À la demande de l'utilisateur : fusionner `nuit` dans `main` et publier. Le site en ligne a déjà la correction du solveur, pas la bibliothèque.
- Par ordre de gain : plusieurs tailles de relance à tapis profond, d'autres répartitions de prix, puis les flops à trois joueurs.
