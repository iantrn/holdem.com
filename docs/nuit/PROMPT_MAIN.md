# Consigne : afficher ma main actuelle

Reçue le 26 décembre 2026, après le push de l'[écran de résultat](PROMPT_UI.md). Texte de la demande, tel quel :

> # Ajout à la tâche d'interface : afficher ma main actuelle
>
> À faire avant le push de l'étape 3, puis reprends les vérifications comme prévu. Si ce push est déjà fait, mets les vérifications en pause avec un point de sauvegarde, fais ceci, pousse nuit, puis reprends.

## Besoin

Pendant le jeu, on ne voit pas quelle main on a. Affiche-la en clair : "Double paire, rois et sept", "Brelan de valets", "Tirage couleur", etc.

## Affichage

- Une seule ligne discrète, collée à mes cartes ou à ma plaque sur la table (components/PokerTable.tsx), partout où je joue : puzzles, séries, mode Jouer, correction et relecture.
- Elle se met à jour au flop, au turn et à la river. Avant le flop : rien.
- Les tirages s'ajoutent à la main faite ("Paire de rois · tirage couleur") et disparaissent à la river.
- Si la combinaison vient uniquement du tableau, dis-le ("Paire sur le tableau"), pour ne pas laisser croire que je l'ai avec mes cartes.

## Contraintes

- Réutilise l'évaluateur (src/domain/evaluator.ts) et les libellés existants (ui/labels.ts) : pas de second calcul de mains.
- Ne casse rien : la table, les cartes, les plaques et les boutons ne bougent pas et ne se chevauchent pas. Ne fais pas grandir la page sur téléphone. Un texte long passe en forme courte sans être coupé.
- Seule ma main est décrite, jamais celle des adversaires cachés.
- Texte lisible par les lecteurs d'écran.

## Vérification

Tests unitaires des libellés : chaque catégorie, combinaison du tableau, quinte à l'as bas, tirages au flop et au turn. Captures avant/après à 360 × 740 et 390 × 844, à 2, 6 et 9 joueurs, avec le libellé le plus long : compare-les et corrige tout déplacement ou chevauchement. Commit et push sur nuit uniquement.
