# Produit

## Pour qui

Une personne francophone qui veut progresser au Texas Hold'em No-Limit, seule, à son rythme, du débutant complet au joueur intermédiaire. Elle utilise un ordinateur ou un téléphone, parfois hors ligne.

## Parcours principaux

1. **Apprendre** : suivre une leçon courte, répondre au contrôle, enchaîner sur un exercice du même thème.
2. **S'exercer** : résoudre un spot, lire pourquoi, revoir plus tard ce qui a été raté.
3. **Jouer** : une table contre des bots, avec ou sans aide, puis relire la main.
4. **Analyser** : rejouer une main rue par rue, lire la revue, essayer une autre ligne.
5. **Étudier** : consulter des ranges, calculer équité, cote, combos.
6. **Se situer** : voir ses points faibles et la prochaine étape conseillée.

## Catalogue

| Zone | Contenu |
|---|---|
| Accueil | Reprise, leçon suivante, défi du jour, révisions dues, activité récente |
| Apprendre | Parcours, leçons avec quiz, glossaire, signets, recherche |
| Exercices | Défi du jour et archives, séances adaptatives de 10 questions avec bilan et reprise des erreurs, thèmes et filtres, Rush chronométré, révision des erreurs |
| Puzzles | Décisions avant et après le flop, générées à partir d'une graine ; cinq modes : classique avec cote, série de 3 ou 5 minutes, puzzle du jour, par thème, « Mes faiblesses » ; indice, reprise des erreurs, bilan et progression par thème, position, rue et sens de l'erreur |
| Jouer seul | Table de 2 à 6 places contre des bots décrits, mode guidé ou défi, place fixe au choix, mains à coucher passées sur demande, bilan des décisions en fin de main, reprise d'un spot. En tête-à-tête contre le solveur, de 15 à 200 bb : aucune aide pendant la main, chaque décision relue après, mains les plus coûteuses |
| Analyser | Saisie manuelle, import, lecture rue par rue, revue, branches alternatives, notes |
| Étudier | Bibliothèque de ranges calculées, par format, joueurs et tapis, suivie action par action, avec fréquence et EV de chaque main ; chartes préflop, à lire ou à reconstituer de mémoire, ranges, équité, cote du pot, outs, SPR, combos, tailles de mise, push/fold, solveur à deux joueurs du préflop à la rivière, solutions enregistrées, solveur de table de 2 à 9 joueurs |
| Statistiques | Exercices, puzzles et tête-à-tête, chaque source à part ; résultats par thème, rue, position ; maîtrise de chaque thème ; sens des erreurs ; tendances avec taille d'échantillon |
| Séance du jour | Révisions, erreurs, point faible et question du jour enchaînés depuis l'accueil |
| Bibliothèque | Mains, ranges, notes, séries personnalisées ; recherche, étiquettes, export |
| Paramètres | Affichage, accessibilité, export, import, suppression |

## Hors périmètre

- Tout ce qui demande un autre humain : table en ligne, appariement, club, tournoi, chat, message, forum, fil social, comparaison entre amis, classement public.
- Toute économie : portefeuille, solde, bankroll, pièces, gemmes, monnaie d'expérience, jetons gagnés ou achetés, dépôt, retrait, paiement, récompense échangeable.
- Autres variantes que le No-Limit Hold'em. Vidéos, coachs et témoignages : aucun contenu de ce type n'est simulé.
- Solution certifiée à plus de deux joueurs : l'équilibre n'y garantit rien à celui qui le joue. Le solveur de table y donne des approximations et des règles, étiquetées comme telles.
- Puzzles de flop et de turn à trois joueurs, et de tout ce qui suit le flop à quatre et plus : aucune solution sûre à enseigner. La rivière à trois joueurs existe, sans classement et étiquetée « approximation ».
- Aide pendant une partie réelle : le solveur sert à l'étude, hors table.

## Critères d'acceptation

Un critère par jalon, contrôlé par des tests : voir la colonne « Contrôle » de `docs/plan/ROADMAP.md`.

## Données et vie privée

- Tout reste dans le navigateur (IndexedDB). Aucun compte, aucun serveur, aucune requête externe, aucune mesure d'audience. Une politique CSP `connect-src 'self'` l'impose dans la version construite.
- Données conservées : réglages, progression des leçons, réponses aux exercices, puzzles joués, cotes et séries, décisions notées, dix mains les plus coûteuses contre le solveur, meilleure copie de chaque charte, mains enregistrées, ranges, notes, séries.
- Export et import dans un fichier JSON versionné. Suppression totale depuis les paramètres.
- Aucun tapis, gain ou perte n'est cumulé d'une main à l'autre.

## Nature des chiffres affichés

| Étiquette | Sens |
|---|---|
| Exact | Énumération complète ou formule |
| Estimation | Échantillonnage, avec nombre de tirages et intervalle à 95 % |
| Heuristique | Règles écrites pour ce projet, sans garantie d'optimalité |
| Solveur | Équilibre calculé d'un jeu défini, avec exploitabilité mesurée : push/fold, écrans « Solveur » et « Solveur préflop », puzzles d'après flop |
