# Direction visuelle

Une seule direction pour tout le produit. L'ADR 0012 en garde les décisions ; elle remplace l'ADR 0009. Elle vaut pour chaque écran, présent ou futur.

## La direction en cinq lignes

- **Produit.** Une personne seule travaille son Hold'em : elle reçoit une main, décide, puis lit ce que la décision vaut.
- **Caractère.** Concentré, tactile, précis.
- **Monde.** Le tapis vert d'un cercle de jeu, tard : feutrine éclairée par une seule lampe, bourrelet de cuir sombre, cartes blanches à gros numéro, jetons d'argile rayés sur la tranche.
- **Moments.** Deux, pas plus. **La table** : feutrine, cuir, cartes, piles de jetons dont la hauteur et la couleur disent la mise. **La grille des 169 mains**, teinte dans le vert du tapis. La matière et la couleur vont là. Le reste est encre sur fond sombre.
- **Signature.** *Votre main se tient, le tableau se pose.* Vos deux cartes sont toujours croisées, comme tenues entre les doigts. Toutes les autres sont à plat, rangées par rue : trois, une, une. Ce geste se retrouve partout où l'application parle d'une main, y compris au-dessus de la correction : on juge une décision en regardant les cartes.

Le thème sombre est le thème par défaut. Le clair suit les mêmes règles : la pièce s'éclaire, la table ne change pas.

## Ce qui n'est pas permis

Or, feutrine en fond de page, néons, roulettes, jetons décoratifs, texture bruitée : c'est le casino, pas le travail. Le vert de la table n'habille ni les boutons, ni la navigation, ni les titres.

## Règles

### Couleur

| Rôle | Sombre | Clair |
| --- | --- | --- |
| Fond de page | `#131211` | `#f4f2ed` |
| Surface (outil, bord de table) | `#1c1a18` | `#ffffff` |
| Creux (champ, sélection, survol) | `#2a2724` | `#e9e6df` |
| Encre principale | `#f3eee4` | `#1b1917` |
| Encre secondaire | `#c3bcb0` | `#544e46` |
| Encre discrète | `#a59e92` | `#645d54` |
| Action principale | ivoire `#f3eee4`, texte sombre | encre `#1b1917`, texte ivoire |
| Feutrine | `#1b6348` au centre, `#14503a` au bord | la même |
| Cuir | `#2b211c` | le même |
| Carte | `#fbf8f1` | la même |

- **L'action principale est ivoire.** Une seule par écran.
- **Le jaune `#f2c14b` veut dire « à vous »**, et rien d'autre : la place qui doit parler, le moment lu dans une main.
- **Vert et rouge portent un verdict**, toujours avec un mot et une icône. Dans la grille, le vert veut dire « cette main se joue », plus clair quand la mise monte.
- **Les jetons ont leurs couleurs de cercle** : 1 bb blanc, 5 bb rouge, 25 bb vert, 100 bb noir, bleu pour la fraction. Le montant exact est toujours écrit à côté.
- Un lien est de l'encre soulignée. Aucune teinte réservée aux liens.
- Une courbe est ivoire, son intervalle est gris. Une réussite de 52 % n'a pas à être verte.
- Filets à 10 % de l'encre. Les bords de champ gardent 3:1, les textes 4,5:1.
- Ni dégradé d'une teinte à une autre, ni lueur, ni ombre colorée. La feutrine s'assombrit vers le bord, c'est tout.

### Typographie

- **Besley** (Clarendon, OFL 1.1) pour les titres et les verdicts. C'est la lettre des enseignes de cercle. Jamais dans un bouton, une étiquette ou un tableau.
- **Outfit 800** (OFL 1.1) pour le numéro des cartes seulement : treize signes, 1,7 Ko, dans `src/ui/fonts/`.
- **Instrument Sans** pour tout le reste. Son zéro n'est pas barré et ses chiffres ont tous la même largeur.
- Six tailles : 13, 14, 16, 18, 22 et 30 px. Exceptions : leçons à 17 px, barre basse du téléphone à 12 px. Graisses 400, 500 et 600.
- Casse de phrase, pas d'italique. La hiérarchie vient de la taille et de l'encre.

### Espacement et rayons

Grille de 4 px : 4, 8, 12, 16, 24, 32, 48. **Un seul rayon de base, celui du coin d'une carte** : carte 5, contrôle 6, surface 10. Rien n'est une pilule, sauf la table elle-même.

### Surfaces

Une surface est un objet : la table, une grille, une ligne qui se remplit. Un formulaire et un graphique s'écrivent sur la page. **Une liste n'est pas un objet.** Elle s'écrit sur la page, ses lignes séparées par des filets, comme une feuille de marque. Pas de cadre arrondi autour d'une liste, d'un texte ou d'un bouton.

### Composants partagés

- **Carte à jouer.** Modèle fourni par l'utilisateur : fond blanc, numéro en gras en haut à gauche, petite enseigne dessous, grande enseigne en bas à droite. Le même dessin à toutes les tailles, en `em` de la carte. Main tenue : la seconde carte couvre la grande enseigne de la première, jamais son numéro. Dos bleu quadrillé, bord blanc.
- **Donne.** Un ruban de feutrine : votre main croisée, puis le tableau par rue. Il précède un verdict sur téléphone, quand la table n'est plus à l'écran. Face cachée et tableau vide, il annonce ce qui reste à jouer : entraînement, Rush, série, bibliothèque vide.
- **Rue.** Cinq emplacements, pleins jusqu'à la rue en cours. Il remplace une icône partout où une ligne parle du flop, du turn ou de la rivière.
- **Plan de table.** Un ovale et ses places, la vôtre pleine. Il dit le nombre de joueurs.
- **Paquet.** Une carte par leçon ; celle qui est lue devient pleine.
- **Table.** Le cuir est assez large pour se voir. Sur chaque plaque, la position vient en premier. Une place couchée se réduit à une inscription. Le pot est le plus gros texte de la table.
- **Fréquences.** La ligne entière se remplit jusqu'à la part jouée. Le nom de l'action, votre choix et le chiffre se lisent dessus.
- **Actions de jeu.** Se coucher, suivre et relancer ont le même poids : l'écran ne souffle pas la réponse.

### Cadre de l'application

Sur ordinateur, la navigation est une bande en haut, des mots et pas d'icônes : la table a besoin de largeur, et une colonne d'icônes à gauche est le cadre de n'importe quel tableau de bord. Sur téléphone et tablette en portrait, elle reste en bas, sous le pouce. Elle défile avec la page : collée en haut, elle couvrirait les commandes au clavier. Contenu jusqu'à 1 360 px.

### Icônes

Lucide, trait de 1,5, 18 px. Barre basse, verdicts, relecture. Ailleurs, une vraie carte, une rue ou un plan de table fait mieux.

### Texte

Vouvoiement, casse de phrase, aucune formule d'accueil. Le titre nomme l'écran. Un libellé court ne prend pas de point.

### Mouvement

Une seule courbe, `cubic-bezier(0.22, 1, 0.36, 1)`, 140 ms. Seuls la couleur, l'opacité et la position bougent. Rien en boucle. Tout s'arrête si le mouvement réduit est demandé.

### Focus

Anneau de 2 px, décalé de 2 px, ivoire sur fond sombre, encre sur fond clair, blanc sur la feutrine.

## Audit de départ

Relevé sur 40 écrans, à 360 × 740 et 1440 × 900. L'application était soignée ; elle n'était pas reconnaissable.

| Signe | Où |
| --- | --- |
| Gris graphite et bouton bleu roi : la palette par défaut d'un tableau de bord | Partout |
| Colonne de gauche, dix icônes au trait, ligne active grise | Navigation |
| Même cadre arrondi à filets pour une liste, un formulaire, un chiffre ou un seul bouton | Exercices, Jouer, Apprendre, Étudier, Résoudre, Statistiques, Paramètres |
| Table en aplat bleu, bord de 9 px : un ovale, pas une table | Table, accueil |
| Le même jeton rouge pour 0,5 bb et pour 26 bb | Table |
| **La correction ne montre aucune carte** : on lit « Erreur » sans voir la main, sous un demi-écran vide | Résultat d'un puzzle, téléphone |
| Fréquences en barres de progression fines | Résultat |
| « Quinte à l'as » en pastille qui mord la plaque et cache le tapis | Table |
| Places couchées en pastilles, aussi présentes que les joueurs | Table |
| « ⅓ du pot » coupé par le bord du sélecteur | Mise, téléphone |
| « Abandonner la main » aussi large que le titre, puis 40 px de vide | Main en cours, téléphone |
| Titres en grotesque de start-up | Partout |
| Flop, turn, rivière et nombre de joueurs seulement écrits | Résoudre, bilan de main |
| Moitié basse vide à 1440 px | Étudier, Exercices, Bibliothèque, Équité |

Les captures d'avant et d'après ne sont pas gardées dans le dépôt.
