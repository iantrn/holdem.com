# Mode Puzzles : conformité au cahier des charges

25 et 26 décembre 2026, branche `nuit`. Chaque ligne donne la preuve qui se relance. « Parcours » désigne `npx tsx scripts/parcours-puzzles.ts` : il construit le site dans un dossier neuf et joue tout le mode sur ordinateur, téléphone de 360 px, iPad en portrait et en paysage, dans Chromium. Les noms entre guillemets sont ceux des tests.

## Contenu

| Exigence | État | Preuve |
|---|---|---|
| Préflop, 2 à 9 joueurs | Satisfait | Huit scénarios, tables de 2 à 9 places dans `preflop.bin`. Parcours : tables à 2, 6 et 9. « table pleine sur un téléphone étroit » : toutes les tailles de table |
| ICM | Satisfait | Scénario « Pression des places payées ». Calcul des prix comparé à une référence écrite à part sur 4 000 tables (`solver/tests/attaque.rs`) |
| Flop à deux joueurs | Satisfait | Quatre scénarios, 250 flops calculés d'avance |
| Turn et rivière à deux joueurs | Satisfait | Huit scénarios, résolus dans le navigateur en un nombre fixe d'itérations |
| Rivière à trois joueurs, non classée | Satisfait | Scénario « Rivière à trois joueurs ». « à trois joueurs : une approximation, sans cote ni statistique » |
| Flop et turn à trois joueurs, tout le postflop à quatre et plus | **Non satisfait** | Masqués : voir plus bas |
| Aucune banque de puzzles | Satisfait | Un puzzle est une graine. « la même graine redonne le même texte » |
| Une réponse n'est jamais fausse | Satisfait dans les limites mesurées | [Contrôles](RAPPORT.md#les-réponses-sont-elles-justes-) |

## Modes

| Exigence | État | Preuve |
|---|---|---|
| Classique | Satisfait | « classique : préflop puis postflop, correction chiffrée et cote gardée », parcours |
| Série de 3 ou 5 minutes, fin à trois erreurs | Satisfait | « série : trois erreurs l'arrêtent, le score reste » joue la série de 5 minutes, le parcours celle de 3 |
| Puzzle du jour | Satisfait | « puzzle du jour : le même après rechargement, marqué comme joué », parcours |
| Entraînement par concept | Satisfait | « entraînement par thème : seulement le thème choisi, sans toucher à la cote », parcours |
| Glicko séparé, préflop et postflop | Satisfait | « la cote monte, baisse, et monte moins avec un indice », « seul le mode classique change la cote » |
| Choix préflop, postflop ou mélangé à tout moment | Satisfait | « série : changer de type ne permet pas de passer un puzzle », « changer de type sans arrêt vide la réserve sans bloquer l'écran » |

## Autour du puzzle

| Exigence | État | Preuve |
|---|---|---|
| Indice | Satisfait | « au clavier : répondre, relire le coup, demander un indice, passer au suivant » |
| Rejouer ses erreurs | Satisfait | « une erreur se rejoue depuis le bilan et en sort une fois réussie » |
| Historique du coup rejouable | Satisfait | Même test au clavier ; parcours, étape « historique » |
| La main continue sur la solution | Satisfait | « la main continue sur la ligne solution après une réponse » |
| Correction : fréquence, EV, grille 13×13, concept, équité requise, défense minimale, bloqueurs | Satisfait | « classique : … », captures `ordinateur-correction-postflop.jpg` et `ordinateur-grille-13x13.jpg` |
| Export et import | Satisfait | « un export puis un import redonnent puzzles, cotes et séries » ; parcours, dans un second navigateur vide |
| Hors ligne après une première visite | Satisfait | « les quatre modes se jouent sans réseau après une première visite », parcours aux quatre formats |
| Clavier | Satisfait | « au clavier : … » |
| Dès 360 px | Satisfait | « table pleine sur un téléphone étroit » : 39 mains, rien ne se recouvre, les cartes du joueur restent au-dessus des choix, et le nom de sa main aussi après le flop. « à 360 × 740, verdict, barres et bouton principal se voient sans défiler » : les 21 scénarios |
| Main du joueur en clair, du flop à la rivière | Satisfait | « ma main en clair, rue par rue », `tests/unit/my-hand.test.ts` |
| Résultat lisible sans la couleur | Satisfait | Le verdict s'écrit en toutes lettres : « classique : … » |

## Ce qui n'est pas satisfait

**Flop et turn à trois joueurs, et tout ce qui suit le flop à quatre joueurs et plus.** Trois causes :

1. À plus de deux joueurs, aucun algorithme connu ne garantit un équilibre. À la rivière, l'erreur se mesure quand même : on calcule ce que chacun gagnerait à changer seul de stratégie, et l'on compare deux apprentissages séparés.
2. Ce contrôle exige que chaque main joue pour elle-même. Avec 48 groupes de mains, l'écart mesuré à la rivière allait de 0,4 à 3 % du pot, au-dessus de la limite de 0,5 %. Sans groupes, 109 rivières sur 120 passent la limite. Au flop et à la turn, jouer sans groupes multiplie l'arbre par le nombre de cartes à venir : hors de portée des tables et du navigateur.
3. Les réponses à deux joueurs ne valent pas à trois : les réemployer enseignerait des erreurs.

L'exigence reste donc satisfaite en partie seulement : une rue sur trois, à trois joueurs.
