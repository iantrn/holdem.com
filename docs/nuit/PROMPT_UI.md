# Consigne : priorité à l'écran de résultat

Reçue le 26 décembre 2026, pendant les vérifications. Texte de la demande, tel quel :

> # PRIORITÉ : mets les vérifications en pause, fais ceci, pousse, puis reprends
>
> Dépôt iantrn/holdem.com, branche nuit. Autonomie totale : aucune question, aucune validation. Si un choix reste ouvert, prends le plus simple et note-le dans docs/nuit/DECISIONS.md.

## 1. Pause

Maintenant, sans attendre la fin des vérifications :

- Arrête proprement les vérifications et calculs en cours, avec un point de sauvegarde. Les résultats non terminés restent marqués incomplets.
- Note dans docs/nuit/JOURNAL.md ce qui est fait, ce qui reste et la commande exacte de reprise.
- Enregistre ce message dans docs/nuit/PROMPT_UI.md et inscris-le dans le journal comme tâche en cours.
- Committe et pousse nuit.

Si la phase de vérification est déjà terminée, passe directement à l'étape 2.

## 2. Implémenter

Après une décision, il y a beaucoup trop d'informations, surtout sur téléphone (src/ui/screens/puzzles/Correction.tsx et Player.tsx).

À 360 × 740, sans défiler, on voit seulement :

1. Le verdict, avec la variation de cote sur la même ligne.
2. Une phrase : le meilleur coup et la perte, ou une confirmation si le choix est le meilleur.
3. Les actions en barres de fréquence, meilleur coup et choix du joueur marqués par une icône et un texte. Sans EV ni perte.
4. Une phrase d'explication, et l'étiquette "Approximation" quand elle s'applique.
5. Le bouton principal fixé en bas : "Continuer la main" ou "Puzzle suivant".

Deux volets fermés par défaut :

- "Pourquoi" : idée complète, équité et autres chiffres, range adverse, leçon.
- "Détails" : tableau EV et pertes, base de calcul, méthode et écart mesuré, déroulé, "La main suit la solution".

Même hiérarchie en mode Jouer : play/Table.tsx, play/EndReview.tsx, play/Duel.tsx, components/AdvicePanel.tsx. En fin de main, "Main suivante" en évidence, le reste dans un menu secondaire.

Contraintes :

- Affichage seulement : aucun calcul, note, seuil ou donnée ne change, et aucune information n'est perdue.
- "Approximation", "trop incertain pour trancher" et "non notée" restent visibles sans ouvrir de volet.
- Ordinateur et iPad : même hiérarchie, sans bouton fixé si tout est déjà visible.
- Clavier, focus, lecteurs d'écran et zones tactiles de 44 px conservés. Aucune nouvelle dépendance.

## 3. Pousser

- Vérifie seulement ce changement : compilation, tests d'interface concernés (adaptés, jamais désactivés ni affaiblis), et un test à 360 × 740 prouvant que verdict, barres et bouton sont visibles sans défiler.
- Fais des captures à 360 × 740 et 390 × 844 (correction préflop, postflop, fin de main) dans docs/puzzles/captures/, ouvre-les et corrige les défauts.
- Committe et pousse nuit.

## 4. Reprendre

Reprends aussitôt les vérifications là où le journal les a arrêtées, sans refaire les calculs terminés. L'interface ayant changé, refais les contrôles d'interface déjà passés (tests navigateurs, inspection visuelle, captures) et termine par npm run verify. Continue jusqu'aux critères de fin d'origine, puis mets à jour les rapports.

## Limites

Push sur nuit dès que nécessaire. Jamais main, jamais de force push, pas de fusion, de déploiement ni de GitHub Actions.
