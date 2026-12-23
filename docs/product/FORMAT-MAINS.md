# Format texte des mains, version 1

Une information par ligne, sous la forme `Clé : valeur`. Les lignes vides et celles qui commencent par `#` sont ignorées. Majuscules et accents des clés sont sans importance.

| Clé | Obligatoire | Valeur |
|---|---|---|
| `Titre` | non | Texte libre |
| `Joueurs` | non | De 2 à 6, 6 par défaut |
| `Tapis` | non | Un montant en bb pour tous (`100`), ou une liste séparée par des points-virgules (`BTN 100; BB 42,5`). 100 par défaut |
| `Héros` | oui | Position, puis deux cartes : `BB Ah9h`. Sans cartes, la main se rejoue mais n'est pas relue |
| `Adversaire` | non | Même forme, une ligne par adversaire dont les cartes sont connues |
| `Tableau` | selon la main | De 0 à 5 cartes, dans l'ordre |
| `Actions` | oui | Voir ci-dessous. Peut continuer sur plusieurs lignes |
| `Notes` | non | Texte libre, jusqu'à la fin de la main |

- **Positions** : `UTG`, `HJ`, `CO`, `BTN`, `SB`, `BB`. À cinq, `UTG` disparaît, puis `HJ` à quatre et `CO` à trois. À deux : `BTN` et `BB`.
- **Cartes** : rang `2` à `9`, `T`, `J`, `Q`, `K`, `A`, puis couleur `s` pique, `h` cœur, `d` carreau, `c` trèfle.
- **Blindes** : 0,5 et 1 bb, sans ante.
- **Actions**, dans l'ordre de parole, séparées par des espaces : `f` se couche, `x` parole, `c` suit, `b3` mise 3 bb, `r7,5` relance à 7,5 bb au total. `/` marque le début de chaque nouvelle rue.
- Plusieurs mains dans un fichier : les séparer par une ligne `---`.

```
Titre : Tirage couleur en grosse blinde
Joueurs : 6
Tapis : 100
Héros : BB Ah9h
Adversaire : BTN KsQd
Tableau : 8h 4h Kc 2s 5h
Actions : f f f r2.5 f c / x b2.75 c / x x / b6 c
Notes : Payer était-il rentable au flop ?
```

Toute main importée est rejouée par le moteur. Une carte en double, une action illégale ou un `/` mal placé la fait refuser, avec la raison.
