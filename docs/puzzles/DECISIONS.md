# Décisions du mode Puzzles

Une ligne par choix resté ouvert dans la demande. Les mesures sont dans [RAPPORT.md](RAPPORT.md) et [../solver/BASELINE.md](../solver/BASELINE.md).

## Génération

- **Un seul générateur, en Rust** (`solver/src/puzzle/`). Le programme natif qui vérifie des milliers de graines exécute donc le même code que le navigateur. Le texte d'un puzzle ne contient que des entiers : il est identique au caractère près en natif et en WebAssembly.
- **Une graine donne un puzzle, pour une version donnée.** La version réunit celle du générateur et celle des tables. Une erreur gardée d'une autre version ne se rejoue pas : elle ne serait plus la même main.
- **Itérations fixes**, jamais d'arrêt au chronomètre. Le hasard de chaque étape vient de la graine et du rang de l'étape : jouer un coup de plus ne change pas les suivants.
- **Flops tirés parmi les 50 calculés par ligne**, avec une permutation des couleurs. Le flop garde son poids réel.
- **Préflop et flop se lisent dans les tables**, sans calcul. Turn et rivière se résolvent dans le navigateur.
- **Actions adverses tirées de la stratégie calculée**, cartes adverses comprises.
- **Seules les parties de la table qui comptent s'affichent.** Des joueurs couchés d'entrée de jeu peuvent être retirés pour varier le nombre de places. Leurs cartes sont inconnues dans tous les cas, donc la réponse ne change pas. Il reste toujours au moins trois places, sinon le bouton paierait la petite blinde.
- **Doublons** : deux puzzles de même signature (scénario, ligne, main et tableau) ne sortent pas à la suite.

## Filtres et notes

- Seuils de la demande : meilleur coup à moins de 0,5 % du pot, acceptable jusqu'à 2 % et jouée au moins 5 % du temps, écart d'au moins 5 % du pot entre la meilleure et la pire action.
- **Un puzzle n'est posé que si sa note résiste à l'erreur du calcul.** Une turn ou une rivière se résout à 0,5 % du pot près : une action perdant 0,4 ou 2,1 % ne se note pas avec certitude. Marges appliquées après le flop : « erreur » seulement au-delà de 6 %, « meilleur » et « acceptable » sous 1 % et jouée au moins 50 % ; pour une relance avant la rivière, « erreur » au-delà de 10 %. Entre deux, la main est écartée. Seule la limite entre « meilleur » et « acceptable » reste sans marge : les deux notes disent que l'action est bonne. Pourquoi ce changement : [décisions de la nuit](../nuit/DECISIONS.md#notes-des-puzzles).
- **« Du pot »** : le pot au moment de la décision.
- **Avant le flop**, un pot de 1,5 bb rendrait 0,5 % plus petit que l'erreur des mesures. La base est donc le pot, ou 5 bb s'il est plus petit. Les seuils deviennent 0,025 bb, 0,1 bb et 0,25 bb pour une ouverture. L'écran le dit sous le tableau.
- **Main hors range** : présente à moins de 5 % de sa fréquence la plus haute dans la solution. **Ligne improbable** : moins d'une fois sur 2 000 avant le flop, moins de 2 % des coups après. Chaque geste de la ligne doit aussi se jouer au moins 12 % du temps, toutes mains confondues, et 30 % quand plusieurs tailles de mise s'offrent : une action plus rare disparaît parfois d'un calcul plus long ([pourquoi](../nuit/DECISIONS.md#notes-des-puzzles)).
- **Une situation atteinte dans moins de 1 % des coups de sa rue n'est pas posée**, même comme suite d'une main : la main s'arrête là. Le calcul passe trop peu par ces branches. Un flop de pot sur-relancé, résolu de nouveau avec un écart cinq fois plus petit, l'a montré : dans une branche à 0,04 %, une action donnée pour bonne perdait 12,5 % du pot.
- **Un flop calculé sur 125 ne sort jamais** : 4♠ T♥ T♦, à la couleur près, en pot sur-relancé face au cutoff. Son écart est resté à 0,534 % du pot après les 160 itérations prévues, au-dessus des 0,5 % permis.
- Vingt-quatre tirages au plus par graine. Une graine qui échoue rend sa cause, et l'application passe à la suivante.

## Avant le flop

- **Toujours étiqueté « Approximation ».** Les stratégies viennent d'un jeu appris par échantillonnage, où le flop se résume à l'équité et à ce qu'une main en réalise d'habitude.
- **Pas d'entrée sans relance hors des blindes** dans les tables des puzzles. Le modèle, qui ne joue pas le flop, la juge presque aussi bonne qu'une ouverture, même avec deux as. Presque aucune ouverture n'était alors assez nette pour être posée : aucune en début de parole, contre huit mains sans elle. Les tables de l'écran « Solveur de table » gardent cette option.
- **Chaque réponse est mesurée quatre fois** : avec la correction du modèle entière, à 70 % et à 130 %, puis dans un second apprentissage au hasard différent où les mains réalisent moins leur équité. Une note qui change dans l'une des quatre, à deux erreurs types plus 1,5 % de la base près, retire la main.
- **Deux sources, selon ce que chacune sait juger.**
  - *Solutions avec de vrais flops.* Le dépôt en contient déjà, calculées pour l'écran « Solveur préflop » : tête-à-tête, grosse blinde face à une ouverture, petite blinde et bouton face à une ouverture, bataille de blindes. `scripts/puzzles-solveur.ts` les met à plat. Elles seules posent « suivre ou relancer », et ce sont les seules où suivre pour voir un flop peut être la bonne réponse. Une main dont une action a été écartée d'entrée n'a pas d'EV à montrer : elle n'est pas posée. Marge : deux erreurs types d'un gain, soit 0,2 bb, au-delà du seuil d'erreur.
  - *Modèle à 2 à 9 joueurs* pour tout le reste. Il résume le flop à une équité, donc il juge mal un appel qui mène au flop. **Cet appel n'est alors pas proposé**, l'écran dit pourquoi, et la correction le montre « non noté ». Une première version le proposait sans jamais le donner pour bon : elle apprenait à tort à ne jamais suivre, et la réponse se devinait.
- **Tête-à-tête à 100 bb écarté** : son écart à l'équilibre dépasse 0,5 % de la base (0,032 bb pour 0,025 permis). De 15 à 60 bb, il passe.
- **Marges du modèle calibrées sur ces mêmes solutions**, dans `doubt` et `hide` (`solver/src/bin/puzzles/notes.rs`) :
  - ouvrir ou se coucher : marge ordinaire. 145 mains d'ouverture à 100 bb comparées aux chartes, aucun désaccord ;
  - une fois le pot ouvert, une erreur doit coûter au moins 12 % de la base quand se coucher est en jeu, et 20 % entre deux façons de rester ;
  - relancer n'est donné pour bon que s'il bat aussi, d'au moins 5 % de la base, l'appel qui n'est pas proposé ; se coucher, que si cet appel est une erreur nette.

  Sur 220 mains comparées à 100 bb, une seule dépasse 2 % de la base : 0,15 bb, moins que l'incertitude de la référence. Ces règles ont été choisies sur ces mêmes mains : ce n'est pas une preuve pour les autres tables, seulement la meilleure mesure disponible. `tests/unit/puzzles.test.ts` refait la comparaison, et vérifie que chaque action proposée est la bonne au moins une fois sur dix dans son scénario.
- **Mise qui dépasse le tapis du joueur** : la partie qu'il ne peut pas suivre sort du pot pour l'équité requise et les seuils. L'écran donne son montant.
- **Commission des tables de cash** : 5 % du pot, 3 bb au plus, sauf sans flop. Elle est comprise dans les EV et l'équité requise, et écrite sous la correction. Les solutions à deux joueurs n'en ont pas : l'étiquette le dit.
- **Tapis ou fold jusqu'à 10 bb.** Seules ces deux actions existent dans ces tables, et l'écran le dit. Rien ne se joue après le flop : le modèle n'a rien à y estimer.
- **La bonne réponse est tirée avant la main.** Presque toutes les mains se couchent. Tirées au hasard, il suffirait de toujours répondre « fold ». Une réponse que moins de 40 mains demandent sort moins souvent, sinon les mêmes reviendraient.
- **Calibration refaite.** Voir « Erreur trouvée » plus bas.
- **ICM** : tournoi à une table, trois places payées (50, 30 et 20 %), modèle de Malmuth et Harville. L'EV est une part des prix, comptée en grosses blindes de départ. L'équité requise affichée reste celle des jetons, et l'écran dit que les prix en demandent davantage.

## Après le flop

- **Deux joueurs pour le classé.** À trois et plus, aucun équilibre n'est garanti.
- **Rivière à trois joueurs, en entraînement seulement** (`solver/src/three_way.rs`). Le bouton ouvre, les deux blindes suivent, 100 bb. Ces ranges d'avant le flop sont écrites à la main, et l'écran le dit.
  - Le coup entier s'apprend à trois, par échantillonnage. Rien ne vient des résultats à deux.
  - À la rivière, chaque main joue pour elle-même. Avec 48 groupes de mains, l'écart mesuré allait de 0,4 à 3 % du pot.
  - Deux apprentissages au hasard différent doivent donner la même note, et changer seul de stratégie ne doit rien rapporter de plus que 0,5 % du pot. Sinon la main, ou la rivière entière, n'est pas posée : 11 rivières sur 120, et 8 % des mains, sont écartées.
  - Aucun effet sur la cote, les points faibles, les statistiques, la série, le mode classique ni le puzzle du jour.
- **Flop et turn à trois, et quatre joueurs ou plus, masqués** : [pourquoi](CONFORMITE.md#ce-qui-nest-pas-satisfait).
- **Cinq lignes préflop** : bouton contre grosse blinde à 100 et 30 bb, milieu contre grosse blinde, pot sur-relancé hors de position face au bouton, pot sur-relancé en position face au cutoff.
- **Pas de bataille de blindes.** Un flop y coûte 2,9 s par itération contre 0,1 à 0,8 s ailleurs : à lui seul, il prendrait plus que les quatre heures permises.
- **Une ou deux tailles de mise plus le tapis.** Le nombre de tailles est écrit sous la correction.
- **La main continue** sur la ligne solution après une réponse. Une erreur ne mène jamais dans une branche que la solution ne joue pas.

## Cote, modes et stockage

- **Glicko**, une cote par côté. Le niveau d'un puzzle, de 1 à 5, est une règle heuristique : l'écart entre la meilleure action et la plus proche des mauvaises. Aucun joueur réel n'a servi à le régler.
- **Série** : changer de type vaut pour le puzzle suivant. Sinon, un clic permettrait de passer une main difficile.
- **Une erreur quitte la liste** quand la main est rejouée jusqu'au bout sans faute. S'arrêter avant la décision ratée ne suffit pas.
- **Deux onglets** : une main finie dans l'un garde ce que l'autre a fait gagner ou perdre à la cote.
- Un puzzle vaut sa pire décision. L'indice divise le résultat par deux. Seul le mode Classique change la cote.
- **Puzzle du jour** : graine tirée de la date locale, un par type. Pas de serveur, donc pas de comparaison avec d'autres joueurs.
- Le nom du scénario reste caché jusqu'à la réponse, même dans l'indice : « Bluffer à la rivière » donnerait la solution.
- Base locale en version 4. Les anciens exports restent lisibles.

## Calcul dans le navigateur

- **Pas de calcul partagé entre fils.** GitHub Pages n'envoie pas les en-têtes COOP et COEP. À la place, trois workers indépendants : tables, puzzles longs, main en cours.
- **La main en cours passe d'abord.** Le worker des puzzles longs s'arrête de prendre des graines tant qu'elle attend.
- Turn et rivière se préparent dès l'ouverture de l'écran. Quand la réserve manque, un puzzle de flop, lu dans une table, prend la place.
- **Une table de flops qui ne vient pas** est redemandée trois fois, puis laissée de côté. Sans aucune, le préflop reste jouable.
- **Équité d'une seule main** dans la correction. La calculer pour toute la range prenait 90 % du temps d'un puzzle de flop, et vidait la réserve quand on enchaînait sans réfléchir.
- **Gardé** : tampons réutilisés d'une itération à l'autre. **Essayé puis retiré**, faute de gain : exposants de DCFR différents, CFR+ prédictif. Mesures dans BASELINE.

## Erreur trouvée dans la calibration du solveur

Ce que réalise chaque main avant le flop se mesurait sur 8 turns et 3 rivières par flop. Ces turns étaient prises à intervalles réguliers dans le paquet : presque toujours un 4, un 8 et un roi. Le gain était ensuite comparé à une équité calculée sur toutes les cartes. Les mains avec un 4, un 8 ou un roi paraissaient donc trop fortes : 44, 88 et K8o passaient devant K9s et QJs.

**Corrigé pour les puzzles** : 256 flops au hasard, cartes décalées d'un flop à l'autre, et le gain d'une partie sans mise retiré sur les mêmes cartes. `solver/src/realization.rs` vient de ce calcul.

**Pas corrigé dans les tables déjà publiées** de l'écran « Solveur de table » (`public/tables/preflop-*.tab`, et les flops qui en partent) : les refaire dépasse les quatre heures de calcul de cette demande. Commandes, dans l'ordre :

```bash
cargo run --release --manifest-path solver/Cargo.toml --bin tables -- preflop
```

```bash
cargo run --release --manifest-path solver/Cargo.toml --bin tables -- flop
```

```bash
npm run tables:pack
```
