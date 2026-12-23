# Direction visuelle

Une seule direction pour tout le produit. L'ADR 0009 en garde les décisions. Elle remplace l'ADR 0004 et vaut pour chaque écran, présent ou futur.

## La direction en cinq lignes

- **Produit.** Une personne seule apprend le Hold'em : elle voit une situation, décide, puis lit pourquoi.
- **Caractère.** Posé, net, matériel.
- **Monde.** Une table de jeu le soir : la pièce est sombre, le drap bleu roi est éclairé, les cartes sont blanches.
- **Moments.** Deux, pas plus : la table (drap, bord, vraies cartes) et la grille des 169 mains. La couleur et le soin vont là. Tout le reste est gris graphite et se tait.
- **Signature.** *La main se montre avant de se nommer.* Partout où l'application parle d'une main ou d'une situation (accueil, défi, listes, bibliothèque), ses vraies cartes passent devant le titre.

Le thème sombre est le thème par défaut. Le thème clair reste disponible dans les paramètres et suit les mêmes règles.

## Règles

### Couleur

| Rôle | Sombre | Clair |
| --- | --- | --- |
| Fond de page | `#121316` | `#f4f5f7` |
| Surface (panneau, navigation) | `#1a1c20` | `#ffffff` |
| Creux (survol, champ, sélection) | `#25282e` | `#e9ebef` |
| Encre principale | `#eceef2` | `#16181d` |
| Encre secondaire | `#b4b9c4` | `#4d5361` |
| Encre discrète | `#979daa` | `#5d6372` |
| Accent (action principale, lien) | bleu roi `#3b62c9`, lien `#a9c0ff` | bleu roi `#2347a5` |
| Drap | `#1f4096` | `#2347a5` |

- Un seul accent, le bleu roi. Il marque l'action principale, la sélection et les données.
- **Le jaune veut dire « à vous »**, et rien d'autre : la place qui doit parler, le moment lu dans une main.
- Vert et rouge ne servent qu'aux verdicts, toujours avec un mot et une icône.
- Les cartes gardent leurs couleurs et leur blanc dans les deux thèmes.
- Filets à 10 % de l'encre. Ni dégradé de teinte, ni lueur, ni ombre colorée. Les bords de champ gardent 3:1.

### Espacement et rayons

Grille de 4 px : 4, 8, 12, 16, 24, 32, 48. Panneau : marge intérieure de 20. Ligne de liste : 48 au moins. Navigation : 36. Rayons : carte 5, contrôle 8, panneau 14. Un rayon intérieur vaut l'extérieur moins la marge, 4 au minimum.

### Typographie

- **Bricolage Grotesque** pour les titres et l'index des cartes. **Instrument Sans** pour tout le reste : son zéro n'est pas barré, donc « 50 % » et « 8,25 bb » se lisent sans hésiter, et ses chiffres ont tous la même largeur.
- Six tailles : 13, 14, 16, 18, 22 et 30 px. Deux exceptions : le texte des leçons à 17 px, pour la lecture longue, et la barre basse du téléphone à 12 px. Graisses 400, 500 et 600. La hiérarchie vient de la taille et de l'encre, pas du gras.
- Casse de phrase partout. Pas d'italique.

### Icônes

Lucide, trait de 1,5, 18 px, dans une boîte de largeur fixe. Une icône sert à retrouver une rubrique, à lire un verdict ou à manœuvrer la relecture. Jamais à décorer.

### Composants partagés

- **Carte à jouer.** Index en haut à gauche, enseigne en bas à droite ; en petit, l'un sur l'autre. Dos bleu quadrillé, bord blanc.
- **Table.** Un ovale de drap avec son bord. Sur chaque plaque, la position vient en premier, en gras, puis le nom, puis le tapis. Les mises avancent vers le centre, avec un jeton. Le pot est le plus gros texte de la table. Une place couchée s'efface.
- **Liste.** Un seul modèle : panneau, lignes à filets, titre à gauche, détail discret à droite, toute la ligne est cliquable.
- **Boutons.** Un plein par écran, les autres en creux. Supprimer s'écrit en rouge et n'est jamais plein. Se coucher, suivre et relancer ont le même poids : l'écran ne souffle pas la réponse.
- **Graphiques.** Un graphique principal, une seule teinte, grille discrète, intervalle de confiance visible. Le reste est un tableau.

### Mise en page

Navigation de 240 px, contenu fluide jusqu'à 1 360 px. Un exercice et une main se jouent sans défiler sur ordinateur : la table à gauche, la décision à droite ou juste dessous. Sur téléphone, l'ordre est table, décision, déroulé, et les boutons d'action restent sous le pouce.

### Texte

Vouvoiement, casse de phrase, pas de formule d'accueil. Le titre nomme l'écran. Les libellés courts ne prennent pas de point.

### Mouvement

Une seule courbe, `cubic-bezier(0.22, 1, 0.36, 1)`, 140 ms pour une réponse. Seuls la couleur, l'opacité et la position bougent. Rien en boucle. Tout s'arrête si le mouvement réduit est demandé.

### Focus

Anneau de 2 px, décalé de 2 px, bleu clair sur fond sombre, bleu roi sur fond clair, blanc sur le drap.

## Audit de départ

Relevé sur `docs/design/avant/` (57 états, 1 440 et 375 px).

| Signe | Où |
| --- | --- |
| Titre d'accueil qui salue (« Bonjour », « Bienvenue ») au lieu de nommer l'écran | Accueil |
| Diagonale bicolore répétée comme décor | Accueil, Apprendre, Exercices, table, dos des cartes |
| Barre latérale épaisse (4 à 6 px) sur tout ce qui compte | Navigation, notes, avis, lignes, choix, étapes, confirmation |
| Trois cartes identiques sur une ligne | Accueil, Exercices |
| Colonne de 1 088 px collée à gauche, un quart de l'écran vide à 1 440 px | Tous |
| Aucune icône : neuf rubriques sans repère, barre basse en texte seul | Navigation |
| Titres en graisse 700 et 800, resserrés même en petit | Tous |
| Zéro barré qui ressemble à un 8 dans une application pleine de chiffres | Tous |
| Le jaune dit à la fois « actif », « terminé », « à retenir », « focus » et « votre choix » | Tous |
| Six modèles de liste, liens soulignés partout | Apprendre, Exercices, Analyser, Bibliothèque, Statistiques, Accueil |
| Position écrite plus petite que le nom du bot, cinq fois « Équilibré » | Table de jeu |
| Pot en petit texte, mises collées sous les plaques | Table |
| Décision sous la ligne de flottaison : il faut défiler pour répondre | Exercice, table sur téléphone |
| « Relancer à 8,25 bb » coupé sur deux lignes | Table |
| Titre sur trois lignes qui repousse la table | Table sur téléphone |
| Fonds bleutés en thème sombre, sans vrai neutre | Tous, thème sombre |
| Rayons de 3, 4, 6, 8, 10, 14 et 18 px sans règle ; espacements hors grille | Toutes les feuilles de style |
| Deuxième carte posée seule, grand vide à gauche | Cote, tirages et tailles |

## Captures

`docs/design/avant/` et `docs/design/apres/` montrent les mêmes états, avec les mêmes données d'essai inventées pour les captures. Le nom donne l'écran puis la largeur ; `-sombre` et `-clair` désignent l'autre thème que celui par défaut.

Défauts trouvés en comparant, puis corrigés :

- Sur téléphone, les mises couvraient le tableau ou touchaient le pot. Elles se rangent entre la plaque et le bord.
- Le tableau « Par thème » débordait de son panneau. Sous 10 réponses, « trop peu pour conclure » prend la place du graphique.
- Au doigt, « Se coucher » restait allumé après un appui et semblait conseillé. Le survol ne vaut plus que pour une souris.
- En thème clair, la carte du logo se perdait sur la navigation blanche.
