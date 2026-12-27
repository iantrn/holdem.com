# 0005. Moteur de conseil partagé et format texte des mains

**Contexte.** La revue de main, les indices du jeu guidé et les bots ont besoin du même jugement sur une situation. Aucun solveur n'est embarqué.

**Décision.**

- Un seul moteur, `src/strategy/advice.ts`, donne un verdict (recommandé, acceptable, erreur) à chaque action légale. Préflop : chartes, ou équilibre push/fold calculé en tête-à-tête court. Postflop : équité contre une range adverse estimée.
- La range adverse vient uniquement des actions publiques (`src/strategy/opponents.ts`) : charte de départ, puis poids par famille de mains et par action. Les poids ont été choisis pour ce projet. Les cartes réelles de l'adversaire, même connues après coup, ne sont jamais utilisées.
- L'interface sépare ce qui est certain (pot, cote, tapis), ce qui est estimé (équité contre la range supposée) et l'interprétation. Pas de « note de précision » globale.
- Garde-fou : `tests/unit/review.test.ts` vérifie que le moteur ne recommande jamais une action que l'un des 50 exercices relus à la main classe en erreur, ni l'inverse.
- La graine d'échantillonnage dérive de la main : même main, même revue.
- Format texte propre au projet, court et documenté (`docs/product/FORMAT-MAINS.md`). Les historiques des sites de poker ne sont pas lus : formats nombreux, propriétaires et changeants.

**Conséquence.** Changer un poids peut changer d'anciennes revues : elles sont recalculées, jamais stockées, et `REVIEW_VERSION` identifie le modèle.

**Ajout du 27 décembre 2026.** Trois règles à deux joueurs sont recalées sur le solveur (`REVIEW_VERSION` 3). Elles se mesurent avec `scripts/banc-heuristique.ts` et `scripts/banc-flops.ts` : voir `docs/nuit/DECISIONS.md`, idée 12.
