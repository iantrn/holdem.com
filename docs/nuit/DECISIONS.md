# Décisions de la session de nuit

Choix faits sans l'utilisateur. Règle suivie : l'option la plus sûre.

## Notes des puzzles

- **« Meilleur coup » demande maintenant une action jouée au moins 25 % du temps.** Avant, une perte sous 0,35 % du pot suffisait. Or les coups qui passaient de « meilleur » à « erreur » dans un calcul dix fois plus long étaient surtout des actions sans perte mais rarement jouées : les écarter seules fait passer ce taux de 1,21 à 0,45 % des mains posables au flop, et la règle entière à 0,04 %. Nouvelle règle, `sure` dans `solver/src/puzzle/grade.rs` : une action se note si elle coûte au moins 3 % du pot, ou si elle coûte moins de 1 % et se joue au moins 25 % du temps. Une seule action hors de ces deux cas, et la main est écartée.
- **Avant le flop, rien ne change** : le doute y vient des gains estimés, et ses marges sont calées sur des solutions avec de vrais flops.
- **Version 2 des puzzles** : la même graine ne donne plus le même puzzle qu'en version 1.

## Points faibles

- **Vingt décisions comparables** : même notion, même position ou même rue, selon le tableau lu. En dessous, « pas assez de données ».
- **Les statistiques gardent la perte d'EV, pas le résultat du coup.**

## Mains contre le solveur

- **Le bot ne reçoit pas les cartes du joueur.** La fonction qui l'interroge n'a que la vue de sa place. Un test change les cartes d'en face et la suite du tableau : questions et actions restent les mêmes.
- **Ses actions sont tirées au sort selon les fréquences calculées.** Hors couverture, le bot à règles joue à sa place, et l'écran le dit.
- **Seules les notes préflop entrent dans les points faibles.** Mesure sur 196 décisions d'après flop, refaites en 6 secondes au lieu de 0,7 : au flop, 19 des 141 actions notées passaient de « meilleur » à « erreur », à la turn 12 sur 155, à la rivière 7 sur 136. La cause n'est pas la rivière elle-même, résolue à moins de 0,5 % du pot, mais les mains avec lesquelles on y arrive, issues de calculs courts.
- **Au flop et à la turn, la note est une tendance** : « plutôt bon » sous 1 % du pot et jouée au moins 25 %, « plutôt une erreur » au-delà de 5 % et jouée moins de 5 %. Sinon « trop incertain pour trancher ».
- **À la rivière, la note vaut contre ce bot.** Un même coup a plusieurs équilibres, et refaire le calcul en change la perte de 2,8 % du pot au pire sur 50 mains. La note doit donc tenir aussi dans le calcul que le bot a joué, sinon elle ne se dit pas. Elle sert à classer les mains coûteuses, pas à déclarer un point faible.
- **Une donne rejouée ne compte plus** : ses cartes sont connues.
- **Pas de flops précalculés pour ce mode.** Avec les ranges larges du tête-à-tête, un flop coûte 2,9 s par itération : les six heures de calcul vont aux flops des puzzles.
