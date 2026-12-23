# 0002. Moteur pur, déterministe et rejouable

**Décision.** Une main est une configuration plus une liste d'actions. Le moteur recalcule tout le reste. Montants en centièmes de grosse blinde, entiers.

**Règles fixées.**
- Relance minimale : dernière mise ou relance complète. Un tapis inférieur ne rouvre pas les enchères ; plusieurs tapis courts cumulés les rouvrent s'ils atteignent une relance complète pour le joueur concerné.
- Mise non suivie rendue à son auteur avant le calcul des pots.
- Pot partagé non divisible : les centièmes restants vont un par un aux gagnants, à partir de la première place à gauche du bouton.
- En tête-à-tête, le bouton poste la petite blinde, parle premier préflop et dernier ensuite.
- Mélange : graine de 128 bits tirée de `crypto.getRandomValues`, puis Fisher-Yates sur un générateur sfc32. La graine rend la main rejouable.
