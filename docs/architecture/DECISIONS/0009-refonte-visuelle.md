# 0009. Refonte visuelle, sombre par défaut

> Remplacé par l'ADR 0012.

Remplace l'ADR 0004. La direction complète est dans `docs/design/DIRECTION.md`.

- **Thème sombre par défaut**, à la demande de l'utilisateur. Le clair et « Comme l'appareil » restent dans les paramètres. Un réglage déjà enregistré est conservé.
- **Un seul accent**, le bleu roi, sur des gris neutres. Le jaune veut dire « à vous » et rien d'autre.
- **Instrument Sans** (OFL 1.1) remplace Atkinson Hyperlegible Next : son zéro n'est pas barré, dans une application pleine de chiffres. Bricolage Grotesque reste pour les titres et l'index des cartes.
- **Icônes Lucide** (`lucide-react`, ISC), importées une à une : seules celles qui servent sont livrées.
- **Les actions de jeu ont toutes le même poids visuel** : l'écran ne doit pas souffler la réponse.
- Les listes passent par un seul composant, `Row` dans `src/ui/components/Page.tsx`, et un seul style, `.liste`.
