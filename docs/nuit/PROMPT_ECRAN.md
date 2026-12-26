# Consigne : résultat d'une décision, lisible sur téléphone

Reçue le 25 décembre 2026. À faire **après** la [phase finale](PROMPT_QUALIFICATION.md). Texte de la demande, tel quel :

> NE COMMENCE QU'APRÈS AVOIR TERMINÉ ET COMMITTÉ LE TRAVAIL EN COURS.
> Dépôt iantrn/holdem.com, branche nuit. Autonomie totale : aucune question, choisis l'option la plus simple et note-la dans docs/nuit/DECISIONS.md.

## Problème

Après une décision, il y a beaucoup trop d'informations, surtout sur téléphone (src/ui/screens/puzzles/Correction.tsx et Player.tsx).

## Cible

À 360 × 740, sans défiler, on voit seulement :

1. Le verdict, avec la variation de cote sur la même ligne.
2. Une phrase : le meilleur coup et la perte. Si le choix est le meilleur, une phrase de confirmation.
3. Les actions en barres de fréquence, avec meilleur coup et choix du joueur marqués (icône et texte, pas la couleur seule). Sans EV ni perte.
4. Une phrase d'explication, et l'étiquette "Approximation" quand elle s'applique.
5. Le bouton principal fixé en bas, à la place des choix : "Continuer la main" ou "Puzzle suivant".

Deux volets fermés par défaut :

- "Pourquoi" : idée complète, équité et autres chiffres, range adverse, lien vers la leçon.
- "Détails" : tableau EV et pertes, base de calcul, méthode et écart mesuré, déroulé du coup.

À supprimer de la vue principale : "La main suit la solution" (dans Détails) et les notes répétées. La fin du coup tient en une ligne courte. La table reste accessible en remontant.

Maquette donnée juste avant, pour la même demande :

```text
✕ Erreur                     Cote 969 (−31)
Mieux : miser 1,82 bb. Perte : 14,2 % du pot.

  Parole        ░░░░░░░░   0 %   ← vous
✓ Miser 1,82    ████░░░░  50 %
  Miser 4,13    ████░░░░  50 %

Miser dépend de qui ce flop avantage.

▸ Pourquoi        (équité, range adverse)
▸ Détails         (EV, pertes, méthode)

[        Puzzle suivant        ]  fixé en bas
```

## Autres écrans

Applique la même hiérarchie (verdict, une phrase, action suivante, reste replié) au mode Jouer : l'avis guidé et les boutons d'après main de play/Table.tsx, play/EndReview.tsx, play/Duel.tsx, components/AdvicePanel.tsx (indice et relecture). En fin de main : "Main suivante" en évidence, les autres actions dans un menu secondaire.

## Contraintes

- Réorganise l'affichage seulement : aucun calcul, note, seuil ou donnée ne change, et aucune information n'est perdue.
- Les mentions d'incertitude ("Approximation", "trop incertain pour trancher", "non notée") restent visibles sans ouvrir de volet.
- Ordinateur et iPad : même hiérarchie, sans bouton fixé si tout est déjà visible.
- Clavier, focus, lecteurs d'écran et zones tactiles de 44 px conservés.
- Aucune nouvelle dépendance. Adapte les tests au nouvel écran sans les désactiver ni les affaiblir.

## Vérification

Avant et après : captures à 360 × 740 et 390 × 844 de la correction préflop, de la correction postflop et d'une fin de main en mode Jouer, dans docs/puzzles/captures/. Ouvre-les. Ajoute un test Playwright : à 360 × 740, verdict, barres et bouton principal sont visibles sans défiler. Lance npm run verify et npm run e2e, puis corrige jusqu'au vert.

Commits sur nuit, push de nuit dès que nécessaire. Jamais main, jamais de force push.
