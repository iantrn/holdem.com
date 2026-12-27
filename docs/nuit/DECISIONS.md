# Décisions de la session de nuit

Choix faits sans l'utilisateur. Règle suivie : l'option la plus sûre.

## Notes des puzzles

- **« Meilleur coup » demande maintenant une action jouée au moins 25 % du temps** (50 % depuis la version 6, plus bas)**.** Avant, une perte sous 0,35 % du pot suffisait. Or les coups qui passaient de « meilleur » à « erreur » dans un calcul dix fois plus long étaient surtout des actions sans perte mais rarement jouées : les écarter seules fait passer ce taux de 1,21 à 0,45 % des mains posables au flop, et la règle entière à 0,04 %. Nouvelle règle, `sure` dans `solver/src/puzzle/grade.rs` : une action se note si elle coûte au moins 6 % du pot, ou si elle coûte moins de 1 % et se joue au moins 25 % du temps. Une seule action hors de ces deux cas, et la main est écartée.
- **Une ligne dont un geste se joue moins de 12 % du temps n'est plus posée** (`RARE_MOVE` dans `solver/src/puzzle/post.rs`). C'était la cause du reste : sur 3♠ 4♥ 4♦, une mise jouée 7,8 % du temps ne l'était plus que 0,02 % dans un calcul plus long. La question « face à cette mise » n'a alors pas de réponse stable, et le meilleur coup affiché coûtait jusqu'à 36 % du pot.
- **Entre deux tailles de mise, le seuil monte à 30 %** (`RARE_SIZE`, version 4). Un flop neuf a montré qu'une mise à 12,1 % tombait à 0,01 %. Sur 15 flops résolus deux fois, les relances, qui n'ont qu'une taille, gardent leur fréquence dès 6 % ; quand deux tailles s'offrent, le calcul passe longtemps de l'une à l'autre, et 24 % devient 3 %. Au-dessus de 30 %, aucune ne s'effondre. « Parole » compte aussi quand deux tailles s'offrent.
- **« Erreur » demande au moins 6 % du pot, au lieu de 3 %** (version 3). Une action presque jamais jouée a une suite mal calculée : sa perte est surestimée. Sur cinq nouveaux flops et 2 303 puzzles de turn et de rivière résolus de nouveau, huit actions notées « erreur », pour 3,2 à 5,7 % de perte, n'en perdaient presque aucune dans le calcul long. Le puzzle aurait appris à tort à les éviter. Prix : un tiers de mains posables en moins au flop.
- **Avant le flop, rien ne change** : le doute y vient des gains estimés, et ses marges sont calées sur des solutions avec de vrais flops.
- **Cinquante flops par ligne au lieu de 25.** Les 39 de la liste représentative du dépôt d'abord, puis d'autres tirés selon leur fréquence réelle. Les premiers ne changent pas quand la liste s'allonge : un calcul interrompu ne se perd pas.
- **Une relance demande 10 % du pot pour compter comme erreur, tant qu'il reste des cartes à venir** (`SAFE_RAISE`, version 5). Sur 500 mains neuves par scénario résolues dix fois plus longtemps, les deux fausses erreurs étaient des relances de turn : 8,4 et 7,1 % affichés, 0,4 et 0,0 % en réalité. Mesuré ensuite sur les 44 600 mains posables de 500 situations de « Tenir face à une deuxième mise » : les fausses erreurs passent de 0,266 à 0,015 % du poids des mains, pour 31 % de mains écartées en plus. Monter aussi les autres actions à 8 % écarterait encore un tiers des mains, pour 0,006 point de gain : non retenu.
- **Après le flop, une bonne réponse se joue au moins 50 % du temps, au lieu de 25 %** (version 6). Un flop neuf a montré le défaut restant : sur 4♣ T♦ T♥, relancer avec deux valets, donné pour bon et joué 37 % du temps, perdait 4,2 % du pot dans le calcul long, qui ne relance jamais. Le même mécanisme expliquait tous les autres cas : entre deux actions presque égales, le calcul long abandonne la moins jouée. Mesuré sur 19 flops et sur les mains posables des turns et rivières résolues deux fois, 92 274 mains : à 40 %, le taux de « bon » devenu « erreur » est divisé par deux à trois ; à 45 %, il en reste ; à 50 %, il n'y en a plus aucun. Monter plus haut n'apporte rien. Prix : jusqu'à 53 % des mains posables au flop, 0 à 30 % ailleurs. **Conséquence assumée : une décision où deux actions se valent n'est plus jamais posée après le flop.**
- **Versions des puzzles** : à chaque version, la même graine peut donner un autre puzzle. Après le flop, le niveau 5, réservé aux erreurs de moins de 5 % environ, ne sort plus.

## Points faibles

- **Vingt décisions comparables** : même notion, même position ou même rue, selon le tableau lu. En dessous, « pas assez de données ».
- **Les statistiques gardent la perte d'EV, pas le résultat du coup.**

## Mains contre le solveur

- **Le bot ne reçoit pas les cartes du joueur.** La fonction qui l'interroge n'a que la vue de sa place. Un test change les cartes d'en face et la suite du tableau : questions et actions restent les mêmes.
- **Ses actions sont tirées au sort selon les fréquences calculées.** Hors couverture, le bot à règles joue à sa place, et l'écran le dit.
- **Seules les notes préflop entrent dans les points faibles.** Mesure sur 196 décisions d'après flop, refaites en 6 secondes au lieu de 0,7 : au flop, 19 des 141 actions notées passaient de « meilleur » à « erreur », à la turn 12 sur 155, à la rivière 7 sur 136. La cause n'est pas la rivière elle-même, résolue à moins de 0,5 % du pot, mais les mains avec lesquelles on y arrive, issues de calculs courts.
- **Au flop et à la turn, la note est une tendance** : « plutôt bon » sous 1 % du pot et jouée au moins 25 %, « plutôt une erreur » au-delà de 5 % et jouée moins de 5 %. Sinon « trop incertain pour trancher ».
- **À la rivière, la note vaut contre ce bot**, avec les marges des puzzles d'avant la version 6 : 6 % pour une erreur, 1 % et 25 % du temps pour une bonne action. Un même coup a plusieurs équilibres, et refaire le calcul en change la perte de 2,8 % du pot au pire sur 50 mains. La note doit donc tenir aussi dans le calcul que le bot a joué, sinon elle ne se dit pas. Elle sert à classer les mains coûteuses, pas à déclarer un point faible.
- **Une donne rejouée ne compte plus** : ses cartes sont connues.
- **Pas de flops précalculés pour ce mode.** Avec les ranges larges du tête-à-tête, un flop coûte 2,9 s par itération : les six heures de calcul vont aux flops des puzzles.

## Phase finale : entretien du code

- **Quatre découpages, aucun changement de résultat** : l'étude du solveur de table par rôle (`src/workers/study/`), les messages des workers en unions discriminées, le programme `puzzles` par commande (`solver/src/bin/puzzles/`), `exactOptionalPropertyTypes` activé. Preuve : 677 décisions de table tirées au hasard et sept commandes de `puzzles` donnent les mêmes sorties avant et après, à l'octet près hors temps de calcul.
- **`noUncheckedIndexedAccess` n'est pas activé.** L'option signale 1 276 accès dans 120 fichiers. Ceux des règles, des leçons, de l'entraînement, du stockage et de l'interface ont été relus : aucun vrai défaut. Les corriger demanderait des centaines de `!` qui n'ajoutent aucun contrôle, dans du code de calcul déjà couvert par les tests.
- **Le budget de poids n'a pas bougé.** Le découpage de l'étude ajoutait 0,4 Ko et dépassait les 320 Ko. Compensé par un bloc répété mis en commun dans `flops.ts`, les clés de développement des icônes retirées à la construction, et cinq petites pièces d'interface réunies en un fichier. Total : 319,4 Ko, premier chargement 86,3 Ko.

## Écran de résultat

Demande : [PROMPT_ECRAN.md](PROMPT_ECRAN.md). Affichage seulement : aucun calcul, note ou seuil touché.

- **Sur téléphone (640 px au plus), la correction remonte en haut de l'écran et la table passe au-dessus**, à portée d'un geste. Sur iPad et ordinateur, la page ne défile que si le résultat ne se voit pas déjà.
- **Le bouton principal n'est fixé que sur téléphone.** Ailleurs il reste dans le texte, et ne se colle au bas de l'écran que s'il en sortirait.
- **La cote ne dit plus « préflop » ou « postflop » à l'écran sur téléphone**, faute de place sur la ligne du verdict. Les lecteurs d'écran le lisent toujours, et le détail des deux cotes reste sous les volets.
- **« Solveur » s'affiche au même endroit qu'« Approximation »** : la règle du projet veut une étiquette sur tout nombre, donc sur les fréquences.
- **La phrase d'explication est la première phrase de l'idée du scénario**, déjà écrite. Trois textes ont été recoupés pour que cette phrase se lise seule ; leur sens ne change pas.
- **L'avis d'un coup disparaît quand la main finit** : la relecture le reprend, avec les autres décisions et la même précision sur l'équité.
- **À la fin d'une main, chaque décision est une ligne qui s'ouvre.** Le verdict, ou le doute, se lit sans l'ouvrir. Les bonnes décisions donnent maintenant aussi leur explication.
- **Le menu « Autres actions » est un bloc dépliable natif** : clavier et lecteurs d'écran fonctionnent sans code en plus.
- **Budget de poids tenu sans le relever** : l'écran ajoutait 1,2 Ko. Quinze petits fichiers partagés sont réunis en un seul, ce qui en fait gagner deux.

### Deuxième passe, 26 décembre

Demande : [PROMPT_UI.md](PROMPT_UI.md). L'essentiel existait depuis le 25 décembre ; cette passe retire ce qui restait en trop.

- **Un seul bouton à la fois.** Si la main continue, « Puzzle suivant » passe dans « Détails » : rien n'est perdu, et le bouton du bas ne laisse aucun doute.
- **Pendant le calcul de la suite, le bouton laisse la place à « Suite du coup en calcul… »** : il aurait changé de rôle sous le doigt. « Puzzle suivant » reste possible par « Détails ».
- **La fin du coup et le détail des deux cotes sont dans « Détails »**, puisque la liste de la demande ne les compte pas dans la vue principale. Avant la réponse, les cotes restent sous le puzzle.
- **Sur téléphone, le verdict commence toujours l'écran** : la table est entièrement au-dessus, au lieu d'être coupée.
- **« Solveur » reste affiché quand ce n'est pas une approximation**, pour la règle du projet sur l'étiquette des nombres.
- **En fin de main, « Changer de table » rejoint « Autres actions » et le déroulé rejoint « Détails ».** Pendant la main, le déroulé reste ouvert : il sert à décider.

## Ma main en clair sur la table

Demande : [PROMPT_MAIN.md](PROMPT_MAIN.md). Captures avant et après, à 2, 6 et 9 joueurs : [360 × 740](../puzzles/captures/main-en-clair-360.jpg), [390 × 844](../puzzles/captures/main-en-clair-390.jpg).

- **La ligne s'accroche au bas de ma plaque.** Au-dessus des cartes, ma mise et le pot prennent déjà la place. Elle mord de 6 px sur le vide sous mon tapis et dépasse de 7 px ; elle est hors du flux, donc rien ne bouge.
- **Deux formes, jamais de coupure** : « Double paire, dames et valets · tirages couleur et ventral », ou « 2 paires Q-J · 2 tirages » si la table est trop étroite. Les lecteurs d'écran lisent toujours la première.
- **« Sur le tableau »** quand aucune de mes cartes n'a un rang de la combinaison, ou que ma main vaut exactement le tableau.
- **Seuls mes tirages comptent.** Quatre cartes à quinte entièrement au tableau sont à tout le monde : pas de tirage annoncé, comme dans les conseils. Le tirage couleur à deux cartes du but n'est pas montré.
- **Sans combinaison, un tirage remplace « Carte haute »** : c'est ce qui compte.
- **Sur un téléphone court (752 px de haut au plus), la table des puzzles remonte de 8 px.** Au doigt, les onglets sont plus hauts, et la barre des choix coupait la ligne. Rien d'autre ne change de place. Contrôlé par « table pleine sur un téléphone étroit ».
- **De 7 à 9 joueurs, la ligne n'apparaît jamais** : l'application n'y montre mes cartes qu'avant le flop.
- **Poids tenu sans relever le budget** : les cartes, la table et la grille rejoignent le fichier partagé. Total : 318,8 Ko.

## Réalisation des propositions

Demande : [PROMPT_FINAL.md](PROMPT_FINAL.md). Cahier des charges : [PROPOSITIONS.md](../plan/PROPOSITIONS.md).

- **Budget total de JavaScript et de CSS relevé de 320 à 400 Ko**, sur demande explicite de l'utilisateur. C'est la seule limite touchée : le JavaScript initial reste à 130 Ko, les modules et les tables gardent les leurs, et tout nouvel écran se charge à la demande.

### Idée 3, jouer en un geste

- **La table par défaut ne change que pour une première visite** : deux bots faciles, avis après chaque décision. Tout réglage enregistré est repris tel quel.
- **Une table prête distribue aussitôt** et devient la table proposée ensuite. « Adversaires rapides » garde son réglage : c'est un confort, pas un niveau.
- **Dans les réglages repliés, le bouton s'appelle « Jouer avec ces réglages »** : deux boutons au même nom sur un écran gênent un lecteur d'écran.

### Idée 1, un seul correcteur : abandonnée, et l'idée 5 avec elle

Règle fixée d'avance : abandon si moins d'un tiers des décisions postflop reçoit une note sûre. **Mesuré : 8,3 %** (57 décisions sur 683).

Méthode : 1 607 mains à six simulées entre bots (`playHand`, graines `mesure0` et suivantes, 100 bb, le profil du héros tourne), dont les 220 où le héros est à deux au flop et prend au moins une décision ensuite. Chaque décision postflop est relue par `reviewDuel` dans Chromium, avec les réglages du site (une seconde par décision, quatre cœurs).

| Rue    | Décisions | Calcul complet | Note sûre       |
| ------ | --------- | -------------- | --------------- |
| Flop   | 266       | 0              | 0               |
| Turn   | 233       | 13             | 6 (2,6 %)       |
| River  | 184       | 180            | 51 (27,7 %)     |
| Toutes | 683       | 193            | **57 (8,3 %)** |

- **Pourquoi si peu** : au flop, le navigateur ne calcule qu'un échantillon de cartes à venir, donc jamais une note sûre. À la river, le calcul est complet, mais une note doit être nette et tenir face à deux équilibres voisins ; beaucoup de décisions sont partagées.
- **Plus de temps n'y change rien** : avec cinq secondes par décision, 4 notes sûres sur 51 (7,8 %, 15 mains). L'essai s'est interrompu là, sur les 30 mains prévues.
- **Ce que cela confirme** : quand le solveur tranche, l'heuristique dit l'inverse (recommandé contre erreur) 13 fois sur 57, soit 23 %. Le défaut décrit dans PROPOSITIONS existe ; le remède proposé couvrirait trop peu de décisions et laisserait presque toute une main sans avis. Baisser le seuil de sûreté ferait passer des approximations pour des notes : exclu.
- **Délais** : une main relue en 1,4 s (médiane), 1,9 s au 95e centile.
- **Suite** : l'idée 5 n'admet que des notes sûres, elle tombe avec celle-ci. L'idée 12 s'attaque au même défaut par l'autre côté : corriger les règles.

### Idée 2, séance du jour

- **Composition** : au plus 3 révisions, 2 erreurs de puzzle, 2 puzzles et 2 questions sur un point faible établi, puis de quoi arriver à dix étapes, et le défi et le puzzle du jour pour finir. Aucune source ne prend toute la séance.
- **Pas de puzzle imposé** à qui n'en a jamais joué ; à l'inverse, un joueur de puzzles reçoit le défi du jour, une seule question.
- **Le complément suit la pratique** : exercices, puzzles, ou les deux en alternance.
- **La séance se fige à la première réponse** et se garde jusqu'au lendemain, hors export. Un import l'efface, comme la main en cours.
- **Une erreur de puzzle d'une ancienne version** est remplacée par un autre puzzle du même scénario : la même graine n'y donnerait plus le même coup.
- **« Revient dans une prochaine séance »** pour un puzzle raté, sans date : l'ordre dépend des autres erreurs. Une question ratée a une date, celle de sa révision.
- **La ligne « point faible »** quitte l'accueil : la séance le travaille, et Statistiques le nomme.
- **La table reste sur l'accueil**, comme image de la question du jour, sans lien.

### Idée 4, passerelles entre leçons et puzzles

- **Constat corrigé** : la correction citait déjà une leçon, repliée dans « Pourquoi » et choisie par thème. Restait vrai : aucun lien visible après une erreur, une leçon parfois à côté (la pression des places payées menait aux tapis courts), et aucun lien de leçon à puzzle.
- **Une leçon par scénario** (`SCENE_LESSON`) au lieu d'une par thème. Après une erreur, le lien est dans la phrase d'explication : le résultat garde sa structure à un seul bouton.
- **Six leçons sans puzzle** : le déroulement d'une main, le classement, les actions, le rapport tapis-pot, l'adaptation aux profils et le mental. Aucun scénario ne les travaille ; un lien forcé enverrait un débutant devant une question sans rapport.

### Idée 6, abréviations expliquées

- **Constat confirmé** : « CO » dans le premier quiz, avant la leçon sur les positions. « UTG » s'y trouvait aussi avant d'être expliqué.
- **Premières questions** : celles de niveau 1, écrites ou tirées. Les places y sont en toutes lettres, avec le sigle entre parenthèses pour l'apprendre. Les questions tirées suivent la même tournure à tous les niveaux : un seul texte à maintenir.
- **Sur la table**, les plaques gardent leur sigle, faute de place, mais le toucher ouvre la définition.
- **« bb » n'est pas touchable** : il est partout, et la première leçon l'explique dès son deuxième paragraphe.
- **Un seul sigle touchable par texte** : au clavier, dix arrêts par paragraphe rendraient la lecture pénible.
- **Glossaire** : EV, LJ, MP, UTG+1 et 4-bet ajoutés. La définition d'« Équilibre » était périmée depuis l'arrivée des solveurs ; elle est corrigée.

### Idée 7, exercices dans l'écran

- **Constat confirmé** à 360 × 740 : la dernière réponse d'un spot tombait entre 793 et 1 042 px, pour une barre de navigation à 684.
- **La barre de choix des puzzles** sert aussi aux exercices, au Rush et à la séance du jour, une seule règle de style. Elle disparaît à la réponse : les choix reprennent leur place avec leur explication.
- **Sur téléphone, avant la réponse**, les étiquettes de thème et de niveau et le texte d'introduction s'effacent. Le thème donnait d'ailleurs un indice.
- **L'énoncé d'un spot reste sous la table** : à quatre choix, une ligne de plus au-dessus pousserait la main du joueur sous la barre. L'énoncé d'une question tirée, lui, est toujours visible.
- **Composeur et défis précédents** repliés, sans rien retirer.
- **Corrigé au passage** : un tableau de cinq cartes sortait du drap sur téléphone.

### Idée 8, un seul tableau de progrès

- **Trois sources nommées** : exercices (relus à la main, chartes, calcul exact), puzzles (notés par un calcul), tête-à-tête (noté par le solveur). Une colonne par source, jamais de total : les notes ne se valent pas.
- **« À travailler » réunit tout** : les thèmes ratés aux exercices, puis les points faibles des décisions calculées, avec leur source.
- **Deux seuils gardés** : dix réponses pour afficher un taux, vingt décisions pour un point faible calculé. Ils répondent à deux questions différentes, et l'écran les dit.
- **Le Bilan garde le détail** des puzzles : perte en bb, sortes d'erreurs, rappels, réussite par scénario. Il renvoie à Statistiques en tête.
- **Une main jouée à la table n'y figure pas** : ses décisions ne sont pas notées par un calcul sûr, et rien n'en est gardé sans que le joueur l'enregistre.

### Idée 9, une porte pour les solveurs

- **« Résoudre une situation »** remplace trois lignes d'Étudier. On y choisit la rue et le nombre de joueurs ; le bon solveur s'ouvre avec un exemple prérempli, qui se modifie sur place.
- **Les trois écrans restent**, avec leurs adresses : ils ne répondent pas à la même question (solution préflop déjà calculée, équilibre range contre range, coup complet à plusieurs).
- **Le poids ne baisse pas**, contrairement à ce que la fiche supposait [S]. Les trois écrans partagent déjà la grille, les cartes et le lecteur de solution ; il ne reste pas de code en double à retirer. La page ajoute 0,5 Ko.

### Idée 10, choisir sa place

- **« Votre place »** dans « Régler la table » : fixe, ou elle tourne comme avant. Une place absente de la table choisie (UTG à trois) laisse tourner.
- **« Passer les mains à coucher d'entrée »** ne lit pas la charte seule, mais l'avis complet de la table : la main est passée si se coucher est le seul bon choix et tout le reste une erreur. Une main « à la frontière » est donc servie, et l'indice affiché ne contredit jamais le filtre.
- **Les adversaires parlent pour de vrai** avant chaque main passée, avec la même graine que la table. Leurs actions restent dans le déroulé.
- **Sans effet contre le solveur**, qui note chaque décision, abandon compris.
- **Dit à l'écran** : le nombre de mains passées, et que le rythme n'est plus celui d'une vraie table.
- **Délai mesuré** (Chromium, 45 mains à UTG, SB et BB, 5 bots) : 83 à 230 ms du clic à la décision, jusqu'à 24 mains passées.

**Correction de l'idée 6, trouvée pendant l'idée 10** : au doigt, un sigle ne faisait que 18 à 36 px, sous la règle des 44 px contrôlée par `ipad.spec.ts`, que je n'avais pas relancé. La cible est agrandie sans déplacer le texte ; le test passe sans être modifié.

### Idée 11, maîtrise par thème

- **Trois états** : acquis, en cours, à renforcer. Acquis : la borne basse de l'intervalle à 95 % atteint 75 % sur les trente dernières réponses, soit 19 sur 20 ou 28 sur 30. À renforcer : la borne haute reste sous 75 %. Le seuil est une règle heuristique, dite à l'écran.
- **Trente réponses, pas toutes** : un thème acquis redescend après trois erreurs récentes, quel que soit le passé.
- **Aucun état sous vingt réponses différentes.** Refaire la même question ne compte qu'une fois, avec sa dernière réponse.
- **Une source à la fois** : exercices et décisions calculées sont jugés à part, et la plus basse donne l'état. Dix réponses de chaque côté ne font pas vingt.
- **Deux thèmes sans état**, cote implicite et SPR : trois ou quatre questions chacun, aucun puzzle. Le compte « thèmes acquis » porte donc sur treize.
- **L'état ignore la période choisie** : il décrit les dernières réponses.

### Idée 12, banc d'essai du conseil

- **Le banc** : `scripts/banc-heuristique.ts` tire des puzzles à deux joueurs et compare le conseil aux notes du solveur. Il retrouve le constat de départ : 21,1 % de conseils contraires sur 1 122 décisions d'étude (18,8 à 23,6).
- **Cinq règles essayées, trois gardées.** Les cinq gagnaient sur les graines d'étude puis sur 120 graines neuves (21,6 % à 14,9 %). Une relecture critique a montré que cela ne suffisait pas : un puzzle tire sa bonne réponse à chances égales, donc une réponse rare y pèse trop. J'ai alors remesuré sur des ranges entières (`scripts/banc-flops.ts`) et sur des mains tirées au hasard, résolues au turn et à la rivière.

| Règle, à deux joueurs | Perte avant | Perte après | Mesure | Sort |
|---|---|---|---|---|
| Face à une relance au flop, tapis profonds : suivre au lieu de relancer encore | 7,1, 16,8 et 3,3 | 0,1, 0,2 et 0,6 | 1 154 mains de trois situations | Gardée |
| Face à cette relance : coucher une main sans paire utile ni tirage | 10,7 et 9,4 | 1,6 et 2,0 | 3 364 mains de deux situations | Gardée, réduite |
| Dernier à parler à la rivière, moins de 75 % d'équité contre les mains qui paient : parole | 6,4 | 1,2 | 500 mains au hasard | Gardée, réduite |
| Miser quand le relanceur a renoncé à la rue précédente | 0,5 et 0,1 | 4,4 et 2,5 | 626 mains à la rivière, 57 au turn | Retirée |
| Suivre plus souvent avec un tirage fort au turn | 4,0 | 6,2 | 45 mains | Retirée |

Pertes en % du pot, sur les seules mains où le conseil change.

- **Ce que la relecture a fait réduire** : la deuxième règle couchait aussi des paires moyennes, des tirages et des mains en pot sur-relancé (jusqu'à 31 % du pot perdu) ; elle ne vaut plus qu'en position, dans un pot relancé une fois, tapis profonds, et exclut les tirages ventraux. La troisième faisait passer la parole avec une quinte imbattable et ne gagnait rien au flop. La première ignorait le tapis du joueur.
- **Résultat sur 120 graines jamais vues** (90000 à 90119, 1 255 décisions) : contraires de 21,0 % (18,8 à 23,3) à 17,9 % (15,9 à 20,1), injustes de 5,8 à 5,6 %. Face à une relance au flop, de 35,0 % (27,1 à 43,9) à 6,7 % (3,4 à 12,6). Aucun scénario n'empire.
- **Sur des ranges entières, face à une relance au flop** : perte moyenne de 3,1 à 1,6 % du pot à 100 bb, de 3,4 à 1,5 % à 30 bb, de 7,0 à 6,8 % en pot sur-relancé. Aucune famille de mains n'empire.
- **Les 50 spots relus restent justes** (`tests/unit/review.test.ts`), et cinq tests nouveaux fixent les règles et leurs limites. À trois joueurs et plus, rien ne change : rien n'y est mesuré.
- **Ce qui reste faux** : semi-bluffs au turn (48 % de contraires), paires en pot sur-relancé face à une relance (9 à 11 % du pot perdu), paiements trop rares à la rivière. Les mesures au turn et à la rivière partent des ranges estimées par l'application, pas d'un équilibre ; ce script d'essai n'est pas gardé.
- **`REVIEW_VERSION` passe à 3** : d'anciennes revues peuvent changer d'avis. Elles sont recalculées, jamais stockées.

**Trouvé aux captures finales** : à 360 px, le jeton de mise du joueur couvrait de 7 px la ligne du pot. Le centre de la table est resserré sur téléphone ; un test de `jouer.spec.ts` le contrôle.
