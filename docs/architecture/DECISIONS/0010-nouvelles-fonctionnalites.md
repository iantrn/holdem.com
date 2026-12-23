# 0010. Cinq fonctionnalités d'apprentissage

Choix faits en livrant F1 à F5 (`docs/plan/ROADMAP.md`).

- **Un seul avis par décision.** La graine d'un conseil dépend du rang de l'action dans la main (`adviceSeed`), plus de la partie. La table guidée, le bilan de fin de main et la revue enregistrée donnent donc le même verdict.
- **Une séance compte 10 questions** et n'est pas enregistrée. Chaque réponse l'est, comme avant. « Refaire les erreurs » ne change ni la cote d'entraînement, ni la date de révision.
- **Charte de mémoire : seule une copie faite de mémoire compte.** Une copie reprise après la correction est jugée, mais son score n'est pas gardé. Le recouvrement ignore les mains couchées des deux côtés, sinon une grille vide aurait une bonne note. Un score porte la version des chartes : si elles changent, il ne s'affiche plus.
- **Scores de charte dans `kv`, clé `chartes`.** Pas de nouvelle table, donc pas de migration. Le champ est facultatif à l'import : un ancien fichier reste lisible.
- **Sens des erreurs calculé à la lecture.** Rien de plus n'est enregistré : la question est reconstruite à partir de son identifiant. Une réponse est ignorée si la question a disparu ou si son verdict a changé. Une mauvaise taille de mise ne compte dans aucune tendance.
- **Une tendance n'est mise en avant que si tout son intervalle à 95 % dépasse la moyenne des quatre**, à partir de 10 occasions. Sinon l'écran dit qu'aucune ne se détache.
- **La meilleure main possible est énumérée**, pas déduite. La forme du tableau sert seulement à tirer des réponses variées et à expliquer ce qui manque.
