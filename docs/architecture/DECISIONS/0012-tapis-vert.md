# 0012. Le tapis vert

Remplace l'ADR 0009. La direction complète est dans `docs/design/DIRECTION.md`.

**Contexte.** L'interface était propre mais interchangeable : gris graphite, accent bleu, colonne d'icônes, listes en cadres arrondis. L'utilisateur demande une application reconnaissable comme une application de poker sérieuse.

**Décisions.**

- **Palette** : neutres légèrement chauds, feutrine verte et cuir réservés à la table, action principale ivoire. Le bleu ne reste que sur le dos des cartes et les carreaux.
- **Besley** (OFL 1.1) remplace Bricolage Grotesque, à poids égal : 37 Ko contre 41 Ko en latin. Aucune dépendance de plus.
- **Navigation en haut sur ordinateur** (à partir de 960 px). La table et la décision tiennent alors côte à côte dès cette largeur, au lieu de 1 200 px.
- **Les listes ne sont plus encadrées.** Un seul style, `.liste`, et un seul composant, `Row`, comme avant.
- **Des jetons à la valeur.** La pile est tirée du montant et reste illustrative : cinq jetons au plus, le nombre exact à côté.
- **La main du joueur est croisée partout, le reste est à plat.**

**Ajout du 27 décembre 2026.** Le dessin des cartes suit un modèle fourni par l'utilisateur : blanc, numéro sans empattement, petite et grande enseigne. Outfit 800 est réduite à treize signes (1,7 Ko) et rangée dans le dépôt avec sa licence, sans dépendance de plus.

**Ce qui ne change pas.** Aucun calcul, aucune note, aucun libellé d'action ni aucune fonctionnalité. Sombre par défaut, actions de jeu de même poids, jaune réservé à « à vous », icônes Lucide.

**Crédit.** Méthode : skill *unslop* de Damir Sokolovsky (@heydamir), CC BY 4.0.
