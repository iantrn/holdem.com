# 0003. Provenance des conseils stratégiques

**Décision.** Quatre étiquettes : exact, estimation, heuristique, solveur.

- **Chartes préflop** : écrites pour ce projet, 6 joueurs, 100 bb, sans ante ni prélèvement. Étiquette « heuristique ». Elles ne viennent d'aucun solveur ni d'aucune base tierce.
- **Push/fold en tête-à-tête** : équilibre calculé par `scripts/compute-pushfold.ts`, exploitabilité mesurée et enregistrée avec les données. Étiquette « solveur », valable pour ce seul jeu.
- **Revue de main et indices** : règles heuristiques plus calcul d'équité contre une range adverse estimée, affichée. Aucune « note de précision » globale.
- **Exercices** : chaque action a un verdict (recommandée, acceptable, erreur). Plusieurs actions peuvent être recommandées.
