# 0007. Vérification locale uniquement

**Contexte.** Le dépôt n'a plus de minutes GitHub Actions. Aucun service distant ne doit être nécessaire.

**Décision.** `npm run verify` est le seul contrôle : lint, format, types, tests, construction, budget de poids, puis tests dans Chromium sur la version construite (parcours, téléphone, axe en clair et en sombre, clavier seul, hors ligne). `npm run bench` mesure les temps de réponse ; il reste séparé parce que ses résultats dépendent de la charge de la machine.

**Conséquence.** Rien ne vérifie le code à la place de la personne qui le modifie : lancer `npm run verify` avant chaque commit. Ne pas ajouter de fichier dans `.github/workflows/`.

**Mise en ligne.** GitHub Pages sert la branche `gh-pages`, que `npm run deploy` alimente avec la version construite en local. Le dépôt ne contient aucun workflow ; GitHub exécute seulement sa propre tâche de publication.
