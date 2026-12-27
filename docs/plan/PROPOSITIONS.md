# Propositions pour la suite

26 décembre 2026. Document de décision. Les sections 1 à 4 se lisent en cinq minutes ; les prompts et les annexes servent à agir et à vérifier.

**Réalisé les 26 et 27 décembre 2026, sur la branche `nuit`** : dix idées livrées, deux abandonnées (1 et 5) après la mesure prévue pour en décider. L'état de chacune est dans le [tableau](#2-les-douze-meilleures-idées), les preuves dans [JOURNAL.md](../nuit/JOURNAL.md), les choix dans [DECISIONS.md](../nuit/DECISIONS.md). Le texte ci-dessous reste celui d'avant la réalisation : ses constats décrivent l'application du 26 décembre.

**[C]** : constaté dans le code ou à l'écran, le jour même. **[S]** : supposé, à vérifier avant de construire. Les notes de bénéfice et d'effort sont mon jugement.

## 1. Les trois choses à faire en premier

1. **Un seul correcteur pour les mains jouées.** L'application se contredit. Sur 561 décisions postflop bien tranchées, le conseil de « Jouer » et « Analyser » ne recommande que des actions que le solveur des Puzzles note « erreur » dans 21 % des cas (intervalle à 95 % : 18 à 25 %) **[C]**. Le solveur sait déjà relire une main à deux joueurs : il ne sert qu'au tête-à-tête contre lui.
2. **Une séance du jour qui réunit tout.** L'accueil ignore les Puzzles. Après trois puzzles joués, il propose toujours « Commencer la première leçon » et Statistiques affiche « Réponses : 0 » **[C]**. Le joueur doit choisir seul entre deux défis du jour, deux révisions et trois entrées « points faibles ».
3. **Jouer en un geste.** Sur un écran de 360 × 740, « Distribuer une main » se trouve à 1 059 px, sous sept listes de réglages. La table par défaut assied un débutant face à cinq bots, dont deux « difficile » **[C]**.

Le premier corrige la justesse, le deuxième donne un fil, le troisième lève une friction à chaque visite.

**Contrainte commune [C].** Il reste 1,2 Ko sur le budget de 320 Ko de JavaScript et de styles. Chaque ajout doit donc alléger ailleurs, sans relever le budget. *Depuis, l'utilisateur a relevé cette limite à 400 Ko.*

## 2. Les douze meilleures idées

Classées par bénéfice rapporté à l'effort. Familles : A poursuivre, B créer, C retirer ou fusionner. Détail de chacune en [annexe A](#annexe-a-fiches-des-douze-idées).

| #   | Idée                                                    | Famille | Couvre             | Bénéfice                                | Effort | Risque de justesse | État |
| --- | ------------------------------------------------------- | ------- | ------------------ | --------------------------------------- | ------ | ------------------ | --- |
| 1   | Un seul correcteur : le solveur relit les mains à deux  | A       | Relecture          | Très fort : fin des conseils contraires | Moyen  | Moyen              | Abandonnée : 8 % de notes sûres, il en fallait 33 % |
| 2   | Séance du jour unique à l'accueil                       | C       | Motivation         | Très fort : savoir quoi faire           | Moyen  | Aucun              | Livrée |
| 3   | Jouer en un geste, table adaptée au niveau              | A       | Bots, téléphone    | Fort, à chaque visite                   | Petit  | Aucun              | Livrée |
| 4   | Passerelles leçon ↔ puzzle                              | A       | Débutants          | Fort : comprendre l'erreur              | Petit  | Faible             | Livrée |
| 5   | Refaire ses erreurs de table                            | B       | Points faibles     | Très fort : ses propres mains           | Moyen  | Moyen              | Abandonnée avec la 1 |
| 6   | Abréviations expliquées avant d'être utilisées          | A       | Débutants          | Moyen, dès la première leçon            | Petit  | Aucun              | Livrée |
| 7   | Exercices qui tiennent dans l'écran du téléphone        | A       | Téléphone          | Moyen, à chaque question                | Petit  | Aucun              | Livrée |
| 8   | Un seul tableau de progrès                              | C       | Points faibles     | Fort : un bilan complet                 | Moyen  | Faible             | Livrée |
| 9   | Une seule porte vers les trois solveurs                 | C       | Relecture          | Moyen                                   | Moyen  | Faible             | Livrée, sans baisse de poids |
| 10  | Choisir sa place, passer les mains sans décision        | B       | Bots               | Moyen                                   | Petit  | Faible             | Livrée |
| 11  | Maîtrise par thème : à découvrir, à consolider, acquis  | B       | Motivation         | Moyen                                   | Moyen  | Moyen              | Livrée |
| 12  | Banc d'essai du conseil heuristique                     | A       | Relecture, justesse | Moyen : utile à trois joueurs et plus   | Moyen  | Élevé              | Livrée, à deux joueurs |

## 3. Feuille de route

| Étape                             | Idées     | Terminée quand                                                                                                        |
| --------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------- |
| 1. Dire juste et démarrer vite    | 3, 1, 2   | Une main ne reçoit plus deux avis contraires ; l'accueil tient compte des puzzles ; jouer demande un geste            |
| 2. Relier l'erreur à son remède   | 4, 5, 6, 7 | De toute erreur, un lien mène à une leçon ou à un nouvel essai, sans impasse                                          |
| 3. Alléger, puis approfondir      | 8, 9, 10, 11, 12 | Un seul bilan, une seule entrée pour les solveurs, au moins 10 Ko de marge retrouvés [S]                       |

La 3 vient avant la 1 parce qu'elle est courte et sans risque. La 5 attend la 1 : on ne fait pas refaire une « erreur » que le solveur approuve.

## 4. Idées écartées

- **Précision GTO annoncée à trois joueurs et plus** : aucun algorithme connu ne garantit un équilibre ([conformité](../puzzles/CONFORMITE.md)).
- **Flop et turn à trois joueurs en puzzle** : mesurés hors de portée des tables et du navigateur.
- **Classement, duels, partage de scores** : exigent un serveur et d'autres joueurs.
- **Synchronisation entre appareils** : exige un compte ; l'export et l'import existent.
- **Points, récompenses, série de jours à ne pas rompre** : contraires à la règle « aucune économie » et déjà écartés dans [IDEAS](../product/IDEAS.md).
- **Aide pendant une vraie partie** : interdite par le produit.
- **Coach conversationnel** : exige un serveur, et ses réponses ne seraient pas contrôlables.
- **Import des historiques de sites** : formats changeants, aucun fichier réel pour vérifier (idée 14, [ADR 0005](../architecture/DECISIONS/0005-revue-et-format.md)).
- **Chartes à 20, 40 et 60 bb** : pas de source calculée pour toutes les places. À reprendre si des tables sont produites.
- **Bataille de blindes en puzzle postflop** : un flop coûte 2,9 s par itération, au-delà du temps de calcul admis ([décisions](../puzzles/DECISIONS.md)).
- **Profil de fuites du joueur à partir de sa table de bots** : il faut des centaines de mains pour conclure (idée 9).
- **Test de départ** : trop peu de questions pour placer un joueur ; la recherche de leçon suffit pour l'instant.
- **Notifications, sons, interface en anglais** : bénéfice faible pour un francophone seul.

## 5. Prompts prêts à coller

Règles communes, à laisser en tête de chaque prompt :

```text
Dépôt iantrn/holdem.com. Lis CLAUDE.md, docs/plan/PROPOSITIONS.md et docs/plan/STATUS.md avant de
commencer. Crée une branche dédiée depuis main et pousse-la ; ni fusion, ni publication, ni pull request
sans ma demande. Aucun GitHub Actions. N'affaiblis, ne désactive et ne supprime aucun test ; ne relève
aucun budget : il reste environ 1,2 Ko sur 320. Mesure le poids avant et après, et allège du code
existant si besoin. Si le budget bloque malgré cela, arrête-toi et explique. Montants en centièmes de
bb, textes par t(). Tout chiffre affiché dit s'il est exact, estimé, heuristique ou issu du solveur.
Termine par npm run verify, des captures regardées à 360 × 740 et 1440 × 900, STATUS.md à jour et un
résumé de ce qui n'est pas satisfait.
```

### Prompt 1 : un seul correcteur

```text
But : une main à deux joueurs après le flop est relue par le solveur dans Jouer et dans Analyser. Une
même décision ne reçoit jamais deux avis contraires.

Existant : reviewHand (src/strategy/review.ts) relit par règles ; reviewDuel et gradeMove
(src/strategy/duel.ts) relisent par solveur, mais seulement pour le mode « Le solveur, tête-à-tête ».
Une main de ce mode, une fois enregistrée, est relue par règles dans Analyser.

1. Mesure d'abord. Joue par graines au moins 200 mains à six contre les bots, garde celles qui
   arrivent à deux au flop et passe leurs décisions à reviewDuel. Donne la part notée « solveur »,
   « approximation », non notée, et les délais dans un navigateur. Si moins d'un tiers des décisions
   postflop reçoit une note sûre, arrête-toi et rends la mesure.
2. À la fin de la main et dans Analyser, affiche la note du solveur quand elle est sûre (counted), avec
   son étiquette. Sinon garde l'avis heuristique, étiqueté comme tel. Jamais les deux pour une même
   décision.
3. Préflop, et à trois joueurs ou plus : rien ne change.
4. Le calcul se fait dans le worker, s'annule en quittant l'écran, et la main suivante n'attend pas.
5. En mode guidé, l'avis immédiat reste heuristique. S'il diffère de la note finale, la fin de main le
   dit en une phrase et donne raison au solveur.
6. La note suppose un adversaire qui joue l'équilibre. Écris-le : un bot payeur se bat autrement.
7. N'ajoute pas ces notes postflop aux points faibles : gradeMove les en exclut (trains), garde la règle.
8. Écris un ADR qui amende 0005 (« un seul moteur de conseil »).

Contrôles : une main de duel enregistrée donne la même note à la table et dans Analyser ; test de bout
en bout sur téléphone ; une main à trois au flop garde l'avis heuristique ; REVIEW_VERSION mis à jour si
la revue change.
```

### Prompt 2 : séance du jour

```text
But : l'accueil propose une seule action, « Séance du jour », d'environ dix questions, qui tient compte
des leçons, des exercices et des puzzles.

Existant : Home.tsx ne lit ni les puzzles ni les décisions. Il existe un défi du jour et un puzzle du
jour, une Révision (dueReviews) et des erreurs de puzzle à revoir, weakConcepts et nextTarget.

1. Compose la séance dans une fonction pure et testée de src/training : révisions arrivées à échéance,
   puis erreurs de puzzle à revoir, puis un point faible établi, puis la question ou le puzzle du jour.
   Sans historique : la première leçon et des questions de niveau 1. La graine vient du jour.
2. Chaque élément garde son mode, sa cote et ses règles d'enregistrement. Ne fusionne pas les cotes des
   exercices et des puzzles : ce sont deux échelles.
3. Le bouton dit ce que contient la séance (« 3 révisions, 5 puzzles, 1 défi »). Quitter puis revenir
   reprend au même endroit le même jour.
4. À la fin : ce qui est réussi, ce qui reviendra et quand, et un lien vers la leçon du thème raté.
5. L'accueil garde la leçon suivante et « Jouer ». Retire de l'accueil la ligne de révision et la carte
   du défi, désormais dans la séance. Les deux pages du jour restent accessibles dans leur rubrique.
6. Pas de points, pas de série de jours, pas de relance.
7. Le premier affichage ne doit pas charger le solveur : garde le budget initial de 130 Ko.

Contrôles : après trois puzzles, l'accueil et Statistiques n'affirment plus que rien n'a été fait ;
tests unitaires de la composition (vide, seulement des puzzles, seulement des exercices, tout) ; test de
bout en bout complet à 360 × 740 ; export et import conservent la séance en cours ou l'ignorent proprement.
```

### Prompt 3 : jouer en un geste

```text
But : depuis « Jouer », une main commence en un geste, bouton visible sans défiler à 360 × 740, avec une
table qui convient au niveau.

Existant : Setup dans src/ui/screens/Play.tsx affiche sept listes avant le bouton. DEFAULTS dans
src/ui/screens/play/game.ts choisit cinq bots, dont deux « difficile ».

1. En haut : un résumé de la dernière table (« 5 bots, 100 bb, guidé ») et « Distribuer une main ».
2. Dessous, trois tables prêtes : « Débuter » (deux bots faciles, guidé), « Table de six » (réglage
   actuel), « Le solveur, tête-à-tête ». Un geste choisit la table et distribue.
3. Les listes actuelles passent dans « Régler la table », replié. Rien n'est supprimé.
4. Première visite : « Débuter » est la table par défaut. Des réglages déjà enregistrés sont respectés.
5. Les profils des bots restent lisibles, sous les réglages.

Contrôles : à 360 × 740, le bas du bouton est au-dessus de la barre de navigation (test de bout en
bout) ; une première main commence en un geste depuis « Jouer » ; un ancien réglage enregistré s'ouvre à
l'identique ; clavier et lecteur d'écran atteignent les réglages repliés.
```

## Annexe A. Fiches des douze idées

**1. Un seul correcteur (A, moyen).** _Problème_ : deux avis contraires, voir la mesure en annexe B ; une main de duel enregistrée change de correcteur **[C]**. _Description_ : les décisions à deux après le flop sont relues par le solveur quand sa note est sûre. Les règles restent ailleurs, étiquetées. _Bénéfice_ : le joueur n'apprend plus deux choses opposées. _Justesse_ : moyen ; la note vaut contre un adversaire à l'équilibre, et l'on ignore quelle part des mains à six aura une note sûre **[S]**. _Dépend de_ : rien ; amende l'ADR 0005. _Réussi si_ : aucune décision n'a deux avis contraires, et la part notée par le solveur est publiée.

**2. Séance du jour (C, moyen).** _Problème_ : l'accueil et Statistiques ignorent les puzzles ; deux défis, deux révisions **[C]**. Le guidage est un mécanisme courant : parcours chez [Chess.com][lecons]. La pratique espacée et les tests sont les deux techniques les mieux notées de la revue de Dunlosky, selon [cette synthèse][dunlosky]. _Description_ : un bouton enchaîne révisions, erreurs, point faible et question du jour. Chaque élément garde sa cote. _Bénéfice_ : dix minutes utiles sans choisir. _Justesse_ : aucun, le contenu existe. _Dépend de_ : rien. _Réussi si_ : après trois puzzles, l'accueil en tient compte ; la séance se termine en un seul parcours.

**3. Jouer en un geste (A, petit).** _Problème_ : bouton à 1 059 px sur 740, table par défaut trop dure **[C]**. _Description_ : bouton en haut, trois tables prêtes. Réglages repliés. _Bénéfice_ : jouer tout de suite. _Justesse_ : aucun. _Dépend de_ : rien. _Réussi si_ : le bouton est visible sans défiler à 360 × 740.

**4. Passerelles leçon ↔ puzzle (A, petit).** _Problème_ : la correction d'un puzzle ne mène à aucune leçon, et aucune leçon ne mène aux puzzles ; les exercices, eux, citent leurs leçons **[C]**. _Description_ : chaque scénario de puzzle renvoie à une leçon par son thème. Chaque leçon finit par « S'exercer en puzzle ». _Bénéfice_ : une erreur trouve son explication. _Justesse_ : faible, si une leçon simplifie plus que le puzzle. _Dépend de_ : rien. _Réussi si_ : chaque scénario a au moins une leçon, contrôlé par un test.

**5. Refaire ses erreurs de table (B, moyen).** _Problème_ : une main non enregistrée disparaît à « Main suivante », et une décision ratée ne revient jamais d'elle-même **[C]**. Lichess fait chercher un meilleur coup avant de donner la réponse ([source][lichess-erreurs]) ; Chess.com propose de réessayer ([source][revue]). _Description_ : les vingt dernières mains sont gardées. Leurs erreurs notées par le solveur reviennent sous forme de question, sans la réponse. _Bénéfice_ : s'exercer sur ses vraies erreurs. _Justesse_ : moyen ; seules les notes sûres entrent. _Dépend de_ : 1. Reprend les idées 6 et 7 d'IDEAS. _Réussi si_ : une erreur sûre faite à la table revient en question, et aucune erreur heuristique n'y entre.

**6. Abréviations expliquées (A, petit).** _Problème_ : le premier quiz parle du « CO » dès sa première question, deux leçons avant « Les positions » **[C]**. Ce manque, relevé le 23 décembre, est toujours là. _Description_ : les premières questions nomment la place en toutes lettres. Ailleurs, toucher une abréviation ouvre sa définition du glossaire. _Bénéfice_ : pas de blocage au premier quiz. _Justesse_ : aucun. _Dépend de_ : rien. _Réussi si_ : aucun sigle n'apparaît avant la leçon qui l'explique, contrôlé par un test.

**7. Exercices dans l'écran (A, petit).** _Problème_ : au défi du jour, la dernière réponse se trouve à 975 px sur 740 ; en puzzle, elle est à 676. La page Exercices fait six écrans, dont plus de deux pour « Composer une série » **[C]**. _Description_ : les réponses restent fixées en bas, comme en puzzle. Le composeur et les défis passés se replient. _Bénéfice_ : voir la table et répondre sans défiler. _Justesse_ : aucun. _Dépend de_ : rien. _Réussi si_ : toutes les réponses d'un spot à quatre choix sont visibles à 360 × 740.

**8. Un seul tableau de progrès (C, moyen).** _Problème_ : Statistiques ne compte que les exercices ; le Bilan des puzzles a ses propres points faibles et ses propres seuils **[C]**. _Description_ : Statistiques montre les deux sources, chacune nommée. Le Bilan y renvoie. _Bénéfice_ : une seule réponse à « où est-ce que je perds ? ». _Justesse_ : faible, à condition de ne pas additionner notes relues à la main et notes calculées. _Dépend de_ : rien. Respecte la séparation des cotes. _Réussi si_ : toute activité apparaît dans Statistiques, avec sa source.

**9. Une porte pour les solveurs (C, moyen).** _Problème_ : « Solveur préflop », « Solveur » et « Solveur de table » se suivent parmi neuf outils, et le nom n'aide pas à choisir **[C]**. _Description_ : une entrée demande la situation, puis ouvre le bon outil prérempli. Les adresses actuelles restent valides. _Bénéfice_ : moins d'essais au hasard. _Justesse_ : faible ; chaque écran garde ses étiquettes. _Dépend de_ : rien. _Réussi si_ : une main à deux, à six, ou préflop arrive au bon outil en deux gestes, et le poids baisse **[S]**.

**10. Choisir sa place (B, petit).** _Problème_ : pour travailler la grosse blinde, il faut attendre son tour ; aucune option ne la fixe **[C]**. L'entraîneur de GTO Wizard laisse choisir mains, tableaux et positions, d'après [PokerNews][gtow-trainer]. _Description_ : une place fixe au choix. Une option passe les mains que la charte couche. _Bénéfice_ : plus de décisions par minute. _Justesse_ : faible ; dire que le rythme n'est plus celui d'une vraie table. _Dépend de_ : 3. Reprend les idées 12 et 13. _Réussi si_ : vingt mains de suite à la place choisie.

**11. Maîtrise par thème (B, moyen).** _Problème_ : la progression se lit en cote et en pourcentages ; rien ne dit qu'un thème est acquis **[C]**. Lichess montre forces et faiblesses par thème et fait rejouer les échecs ([source][lichess-tableau]). La ludification aide un peu, et la motivation dépend du sentiment de compétence ([synthèse][motivation]). _Description_ : chaque thème porte un état fondé sur l'intervalle de confiance. L'état baisse si les réponses récentes baissent. _Bénéfice_ : voir ses progrès sans points ni série. _Justesse_ : moyen ; « acquis » ne se dit qu'avec assez de réponses. _Dépend de_ : 8. _Réussi si_ : aucun état sous vingt réponses, et des tests aux bornes.

**12. Banc d'essai de l'heuristique (A, moyen).** _Problème_ : les règles restent seules à trois joueurs et plus, et rien ne suit leur écart au solveur **[C]**. _Description_ : la mesure de l'annexe B devient un script du dépôt. Les règles les plus fausses se corrigent, puis se revérifient sur d'autres graines. _Bénéfice_ : des conseils moins faux là où le solveur ne peut rien. _Justesse_ : élevé ; ce qui vaut à deux ne vaut pas forcément à trois. _Dépend de_ : 1. Répond à une piste de la [feuille de route](ROADMAP.md). _Réussi si_ : la part de conseils contraires baisse sur des graines neuves, sans casser les 50 spots relus à la main.

## Annexe B. Ce que j'ai constaté

Application construite, ouverte dans Chromium à 360 × 740 et 1440 × 900 : 22 écrans, une main contre des bots, un défi, trois puzzles, une main relue. Aucun vrai téléphone.

**Marche bien.** Une main contre les bots se joue en cinq gestes et dix secondes, avec son bilan sur place. Les choix d'un puzzle tiennent sur l'écran du téléphone. Aucun débordement horizontal sur dix écrans mesurés, aucun texte sous 12 px hors des grilles de mains. Les exercices expliquent chaque choix et citent leurs leçons.

**Inachevé, masqué ou approximatif.** Flop et turn à trois joueurs, bataille de blindes postflop et tête-à-tête à 100 bb préflop : masqués. Avis des bots et relectures par règles. Chartes à 100 bb seulement. Notes postflop du duel exclues des points faibles. Première ouverture d'Exercices au-delà du budget de 200 ms sur processeur bridé, d'après [STATUS](STATUS.md), non remesurée ici.

**Frictions.** Bouton de jeu, réponses d'exercice et composeur trop bas (idées 3 et 7). Six onglets de puzzles qui dépassent l'écran. Analyser, Étudier et Statistiques derrière « Plus » sur téléphone. Boutons « Précédent » et « Suivant » qui se touchent dans Analyser. Dans Puzzles, l'erreur ne mène à aucune leçon.

**Doublons.**

| Besoin                   | Lieux actuels                                                                       | Proposition     |
| ------------------------ | ----------------------------------------------------------------------------------- | --------------- |
| Question du jour         | Exercices « Défi du jour », Puzzles « Du jour »                                     | 2               |
| Points faibles           | Entraînement adaptatif, Statistiques « À travailler », Puzzles « Mes faiblesses » et « Bilan » | 2 et 8 |
| Revoir ses erreurs       | Exercices « Révision », erreurs des Puzzles                                         | 2               |
| Course contre la montre  | Exercices « Rush », Puzzles « Série »                                               | Garder les deux |
| Entraînement par thème   | Exercices « Par thème », Puzzles « Par thème »                                      | 4               |
| Relire une main          | Bilan à la table, Analyser, relecture du duel                                       | 1               |
| Solveur                  | Trois écrans dans Étudier                                                           | 9               |

**La mesure des 21 %.** 561 puzzles postflop à deux joueurs, douze scénarios, tirés à partir de la graine 7000. Pour chacun, le conseil de l'application (`advise`, 4 000 tirages quand il échantillonne) est comparé aux notes du puzzle.

- « Contraire » : toutes les actions que le conseil recommande sont des erreurs pour le solveur, quelle que soit la taille proposée. 21,0 % (17,9 à 24,6).
- « Injuste » : la meilleure action du solveur est jugée « erreur » par le conseil. 5,2 % (3,6 à 7,3).
- Le plus fréquent : relancer au flop là où suivre suffit (21 cas), surtout face à un check-raise. Le conseil manque aussi des défenses et des mises à la turn.
- **Limites.** Les puzzles ne posent que des décisions nettes, et ces ranges sont celles de l'équilibre. La part sur de vraies mains contre les bots n'est pas mesurée. Contre un bot payeur, la règle peut avoir raison. Le script est resté hors du dépôt ; l'idée 12 l'y ferait entrer.

## Annexe C. Sources

Les pages sont hors du réseau autorisé dans cette session : je n'en ai lu que les extraits rendus par la recherche. Plusieurs viennent des éditeurs eux-mêmes. À rouvrir avant de s'y appuyer fortement.

- [Chess.com, parcours de leçons][lecons] et [relecture de partie][revue] ; [puzzles][puzzles-chess].
- [Lichess, apprendre de ses erreurs][lichess-erreurs] et [tableau de bord des puzzles][lichess-tableau].
- [PokerNews, entraîneur de GTO Wizard][gtow-trainer].
- [Poker Academy, mains complètes notées selon la perte][poker-academy] : même principe que notre duel contre le solveur.
- [PokerListings, treize applications d'entraînement][listings] : beaucoup visent les classements et l'abonnement, que ce produit exclut.
- [Techniques d'apprentissage efficaces, d'après Dunlosky][dunlosky] et [méta-analyse sur dix techniques][meta].
- [Ludification et motivation, méta-analyse][motivation].

[lecons]: https://support.chess.com/en/articles/8609703-how-do-lessons-work-on-chess-com
[revue]: https://support.chess.com/en/articles/8584089-what-is-game-review
[puzzles-chess]: https://support.chess.com/en/articles/8608686-how-do-puzzles-work-on-chess-com
[lichess-erreurs]: https://lichess.org/blog/WFvLpiQAACMA8e9D/learn-from-your-mistakes
[lichess-tableau]: https://lichess.org/@/lichess/blog/some-puzzling-analysis/YAMFfhUA
[gtow-trainer]: https://www.pokernews.com/poker-tools/gto-wizard/trainer.htm
[poker-academy]: https://poker.academy/blog/post/practice-full-hand-training-guide
[listings]: https://www.pokerlistings.com/poker-training-apps-sites
[dunlosky]: https://www.unb.ca/fredericton/cetl/services/teaching-tips/instructional-methods/effective-learning-techniques.html
[meta]: https://www.doi.org/10.3389/feduc.2021.581216
[motivation]: https://link.springer.com/article/10.1007/s11423-023-10337-7
