import type { Course } from '../types.ts';

export const CALCULS: Course = {
  id: 'calculs',
  title: 'Les calculs utiles',
  level: 'Débutant',
  summary: 'Compter ses outs, lire une cote et savoir si payer est rentable.',
  lessons: [
    {
      id: 'outs-et-tirages',
      title: 'Outs et tirages',
      summary: 'Compter les cartes qui vous améliorent et estimer vos chances de les toucher.',
      minutes: 7,
      requires: ['classement-des-mains'],
      concepts: ['tirages'],
      blocks: [
        {
          type: 'text',
          text: 'Un **tirage** est une main incomplète qui peut devenir forte. Un **out** est une carte encore invisible qui la complète. Compter ses outs, c’est transformer « j’ai un tirage » en un nombre.',
        },
        {
          type: 'cards',
          hole: '9h8h',
          board: 'Td7c2s',
          caption:
            'Avec T-9-8-7, un valet ou un six complète la quinte. Quatre valets et quatre six : 8 outs. C’est une quinte bilatérale.',
        },
        {
          type: 'table',
          head: ['Tirage au flop', 'Outs', 'Au turn', 'D’ici la rivière'],
          rows: [
            ['Paire vers brelan', '2', '4 %', '8 %'],
            ['Quinte ventrale (une carte au milieu)', '4', '9 %', '16 %'],
            ['Deux cartes plus hautes que le tableau', '6', '13 %', '24 %'],
            ['Quinte bilatérale', '8', '17 %', '31 %'],
            ['Couleur', '9', '19 %', '35 %'],
            ['Couleur et quinte bilatérale', '15', '32 %', '54 %'],
          ],
          caption:
            'Chance de toucher au moins un out, arrondie. Au flop, 47 cartes vous sont encore inconnues.',
        },
        {
          type: 'text',
          text: 'De tête, multipliez les outs par **2** pour la prochaine carte, par **4** pour les deux cartes à venir. Avec 9 outs : 18 % et 36 %, proches des vraies valeurs. Avec 15 outs, 4 × 15 donne 60 % au lieu de 54 % : la règle devient trop optimiste.',
        },
        {
          type: 'check',
          question: {
            prompt: 'Combien d’outs avez-vous pour une quinte ?',
            hole: 'QsJd',
            board: 'Kh9s3c',
            choices: ['4', '8', '6'],
            answer: 0,
            why: 'Seul un dix complète K-Q-J-T-9, et il y a quatre dix. C’est un tirage ventral.',
          },
        },
        { type: 'title', text: 'Compter juste' },
        {
          type: 'list',
          items: [
            '**Pas de double compte.** Avec J♥ T♥ sur 9♥ 8♣ 2♥, neuf cœurs et huit cartes de quinte font 15 outs, pas 17 : la Q♥ et le 7♥ sont dans les deux groupes.',
            '**Pas d’out empoisonné.** Une carte peut vous améliorer et donner mieux à l’adversaire. Avec 9♣ 8♣ sur T♥ 7♥ 2♠, le J♥ et le 6♥ font votre quinte, mais aussi une couleur possible.',
            '**Pas de ×4 automatique.** Il suppose de voir le turn et la rivière. C’est sûr si vous êtes à tapis au flop. Sinon, vous devrez peut-être payer encore au turn : utilisez ×2.',
          ],
        },
        {
          type: 'text',
          text: 'Toucher un out n’est pas la même chose que gagner. Sur le premier exemple, face à A♠ A♦, vous avez 34 % d’équité et non 31 % : vous gagnez parfois autrement, et l’adversaire peut aussi s’améliorer.',
        },
        {
          type: 'key',
          text: 'Comptez les cartes qui vous donnent vraiment la meilleure main. Outs × 2 pour une carte, outs × 4 pour deux cartes sans nouvelle mise à payer.',
        },
      ],
      quiz: [
        {
          prompt: 'Combien d’outs avez-vous pour toucher une paire d’as ou une paire de rois ?',
          hole: 'AdKc',
          board: '8s5h2d',
          choices: ['3', '4', '6', '8'],
          answer: 2,
          why: 'Il reste trois as et trois rois, soit 6 outs. Ils ne valent que si une paire suffit à prendre l’avantage.',
        },
        {
          prompt:
            'Vous avez un tirage couleur au turn. Quelle est votre chance de le toucher à la rivière ?',
          hole: 'AcTc',
          board: 'Kc7d4c9s',
          choices: ['Environ 9 %', 'Environ 20 %', 'Environ 35 %'],
          answer: 1,
          why: 'Il reste 9 trèfles parmi 46 cartes inconnues, soit 19,6 %. Les 35 % valent au flop, avec deux cartes à venir.',
        },
        {
          prompt: 'Combien de cartes vous donnent au moins une quinte ou une couleur ?',
          hole: 'KhQh',
          board: 'JhTh4s',
          choices: ['17', '8', '9', '15'],
          answer: 3,
          why: 'Neuf cœurs, quatre as et quatre neuf font 17. L’A♥ et le 9♥ y sont comptés deux fois : il reste 15 cartes.',
        },
        {
          prompt:
            'Au flop, l’adversaire mise et il vous reste tous les deux un gros tapis. Pourquoi éviter le ×4 ?',
          choices: [
            'Parce que vous devrez peut-être payer une autre mise au turn',
            'Parce que la règle ne marche qu’au turn',
            'Parce que l’adversaire peut avoir les mêmes outs',
          ],
          answer: 0,
          why: 'La mise du flop n’achète que le turn. Le ×4 compte aussi la rivière, qui peut coûter une seconde mise.',
        },
      ],
      facts: [
        {
          claim: 'Quinte bilatérale au flop contre une paire d’as',
          hero: '9h8h',
          villain: 'AsAd',
          board: 'Td7c2s',
          equity: 0.34,
        },
      ],
    },
    {
      id: 'cote-du-pot',
      title: 'La cote du pot',
      summary: 'Savoir en quelques secondes si payer une mise est rentable.',
      minutes: 6,
      requires: ['outs-et-tirages'],
      concepts: ['cote-du-pot'],
      blocks: [
        {
          type: 'text',
          text: 'Payer une mise, c’est acheter une chance de gagner le pot. La question n’est pas « vais-je gagner ? » mais « est-ce que je gagne assez souvent pour le prix demandé ? ».',
        },
        { type: 'title', text: 'Le calcul' },
        {
          type: 'text',
          text: 'Divisez ce que vous devez suivre par le pot **après** votre paiement. Le résultat est l’équité minimale : la part du pot qui doit vous revenir en moyenne pour ne rien perdre.',
        },
        {
          type: 'cards',
          hole: 'AhJh',
          board: '8h4hKc',
          caption:
            'Le pot fait 5,5 bb, l’adversaire mise 2,75 bb. Vous payez 2,75 pour un pot final de 11 : il faut 25 %.',
        },
        {
          type: 'table',
          head: ['Mise adverse', 'Équité nécessaire'],
          rows: [
            ['Un tiers du pot', '20 %'],
            ['La moitié du pot', '25 %'],
            ['Deux tiers du pot', '29 %'],
            ['Le pot', '33 %'],
            ['Deux fois le pot', '40 %'],
          ],
          caption: 'Ces valeurs ne dépendent pas de la taille du pot, seulement du rapport.',
        },
        {
          type: 'check',
          question: {
            prompt: 'Le pot contient 10 bb, on vous mise 10 bb. Quelle équité faut-il pour payer ?',
            choices: ['25 %', '33 %', '50 %'],
            answer: 1,
            why: 'Vous payez 10 pour un pot final de 30 : 10 / 30 = 33 %.',
          },
        },
        {
          type: 'key',
          text: 'Équité nécessaire = montant à suivre ÷ pot après avoir suivi.',
        },
      ],
      quiz: [
        {
          prompt: 'Le pot fait 6 bb, l’adversaire mise 3 bb. Équité nécessaire ?',
          choices: ['25 %', '33 %', '50 %'],
          answer: 0,
          why: 'Vous payez 3 pour un pot final de 12, soit 25 %.',
        },
        {
          prompt: 'Vous estimez avoir 30 % d’équité à la rivière. On vous mise le pot. Que faire ?',
          choices: ['Payer', 'Se coucher', 'Cela dépend de la taille du pot'],
          answer: 1,
          why: 'Une mise du pot demande 33 %. Avec 30 %, payer perd un peu à chaque fois.',
        },
        {
          prompt: 'Pourquoi inclure votre propre paiement dans le pot final ?',
          choices: [
            'Parce que vous le récupérez quand vous gagnez',
            'Pour rendre le calcul plus prudent',
            'Parce que le règlement l’exige',
          ],
          answer: 0,
          why: 'Quand vous gagnez, vous reprenez aussi votre mise : elle fait partie de ce que vous remportez.',
        },
      ],
      facts: [
        {
          claim: 'Tirage couleur max au flop contre top paire',
          hero: 'AhJh',
          villain: 'KsQd',
          board: '8h4hKc',
          equity: 0.45,
        },
      ],
    },
    {
      id: 'equite',
      title: 'L’équité',
      summary: 'Estimer sa part du pot contre une main, puis contre une range.',
      minutes: 7,
      requires: ['cote-du-pot', 'lire-une-range'],
      concepts: ['cote-du-pot'],
      blocks: [
        {
          type: 'text',
          text: 'Votre **équité** est la part du pot qui vous revient en moyenne si l’on distribue toutes les cartes jusqu’à l’abattage, sans nouvelle mise. Avec 60 % d’équité dans un pot de 10 bb, votre part moyenne est de 6 bb. À deux joueurs : équité = chances de gagner + la moitié des chances de partager.',
        },
        { type: 'title', text: 'Main contre main' },
        {
          type: 'table',
          head: ['Avant le flop', 'Équité de la première main'],
          rows: [
            ['A♠ A♦ contre K♥ K♣', '81 %'],
            ['A♠ K♦ contre A♥ Q♣', '74 %'],
            ['7♥ 7♦ contre A♠ K♦', '55 %'],
            ['Q♥ Q♦ contre A♠ K♠', '54 %'],
            ['A♠ K♠ contre A♥ K♦', '52 %'],
          ],
          caption:
            'Calcul exact, arrondi. Dans le dernier cas, le pot est partagé environ 9 fois sur 10.',
        },
        {
          type: 'text',
          text: 'Trois repères à retenir. Une paire contre une paire plus basse gagne environ quatre fois sur cinq. Une main qui en domine une autre, environ trois fois sur quatre. Une paire contre deux cartes plus hautes est presque à égalité, avec un léger avantage pour la paire.',
        },
        {
          type: 'cards',
          hole: 'AhJh',
          rival: 'KsQd',
          board: '8h4hKc',
          caption:
            'Vous êtes derrière au flop, avec tout de même 45 % d’équité. Si l’adversaire est à tapis pour la moitié du pot, il vous suffit de 25 % pour payer.',
        },
        {
          type: 'check',
          question: {
            prompt:
              'Deux joueurs sont à tapis, le pot fait 20 bb. Vous avez 35 % d’équité. Quelle est votre part moyenne ?',
            choices: ['3,5 bb', '7 bb', '13 bb'],
            answer: 1,
            why: '35 % de 20 bb font 7 bb. Sur une seule main vous touchez 0, 10 ou 20 bb : l’équité est une moyenne.',
          },
        },
        { type: 'title', text: 'Main contre range' },
        {
          type: 'text',
          text: 'En pratique, vous ne voyez pas la main adverse. On calcule donc l’équité contre toutes les mains de sa range. A♣ Q♦ a 59 % (calcul arrondi, exact pour cette range) face à la range d’ouverture de notre charte CO. Face à une range réduite à QQ+ et AK, elle tombe à 24 %. Vos cartes sont les mêmes : seule l’hypothèse a changé.',
        },
        {
          type: 'text',
          text: 'Deux limites. Le résultat ne vaut que ce que vaut la range supposée. Et tant qu’il reste des mises à venir, vous ne touchez pas toujours votre part : une main faible hors de position se couche souvent avant l’abattage.',
        },
        {
          type: 'key',
          text: 'Équité = part moyenne du pot à l’abattage. Comparez-la à la cote du pot, et précisez toujours contre quelle range.',
        },
      ],
      quiz: [
        {
          prompt:
            'À deux joueurs, vous gagnez 30 % du temps et partagez 20 % du temps. Quelle est votre équité ?',
          choices: ['30 %', '35 %', '40 %', '50 %'],
          answer: 2,
          why: 'Un partage rapporte la moitié du pot : 30 + 20 / 2 = 40 %.',
        },
        {
          prompt: 'Avant le flop, Q♥ Q♦ affronte A♠ K♠ à tapis. Quelle est la situation ?',
          choices: [
            'Les dames sont légèrement favorites',
            'Les dames sont très largement favorites',
            'A-K est favorite, car ses deux cartes sont plus hautes',
          ],
          answer: 0,
          why: 'Les dames ont 54 % d’équité. A-K assortie s’améliore souvent, mais elle part derrière une paire déjà faite.',
        },
        {
          prompt: 'Pourquoi l’équité de A♣ Q♦ chute-t-elle face à la range QQ+, AK ?',
          choices: [
            'Parce que cette range contient moins de combinaisons',
            'Parce que A-Q ne peut plus toucher de paire',
            'Parce que A-Q ne part devant aucune main de cette range',
          ],
          answer: 2,
          why: 'QQ, KK et AA sont déjà des paires au moins aussi hautes que sa dame, et AK la domine. Elle doit s’améliorer à chaque fois.',
        },
        {
          prompt:
            'À la rivière, l’adversaire mise le pot. Vous estimez avoir 40 % d’équité contre sa range. Que faire ?',
          choices: [
            'Se coucher, car vous perdez plus souvent que vous ne gagnez',
            'Payer, car il faut 33 %',
            'Se coucher, car il faut 50 %',
          ],
          answer: 1,
          why: 'Une mise du pot demande 33 %. Avec 40 %, payer est rentable même si vous perdez six fois sur dix, tant que votre estimation est juste.',
        },
      ],
      facts: [
        {
          claim: 'As contre rois',
          hero: 'AsAd',
          villain: 'KhKc',
          board: '',
          equity: 0.81,
        },
        {
          claim: 'As-roi contre as-dame',
          hero: 'AsKd',
          villain: 'AhQc',
          board: '',
          equity: 0.74,
        },
        {
          claim: 'Paire de sept contre as-roi dépareillés',
          hero: '7h7d',
          villain: 'AsKd',
          board: '',
          equity: 0.55,
        },
        {
          claim: 'Dames contre as-roi assortis',
          hero: 'QhQd',
          villain: 'AsKs',
          board: '',
          equity: 0.54,
        },
        {
          claim: 'As-roi assortis contre as-roi dépareillés',
          hero: 'AsKs',
          villain: 'AhKd',
          board: '',
          equity: 0.52,
        },
        {
          claim: 'Tirage couleur max au flop contre une paire de rois',
          hero: 'AhJh',
          villain: 'KsQd',
          board: '8h4hKc',
          equity: 0.45,
        },
        {
          claim: 'As-dame contre la range d’ouverture du CO',
          hero: 'AcQd',
          villain:
            '22+, A2s+, K5s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 76s, 65s, 54s, A8o+, KTo+, QTo+, JTo',
          board: '',
          equity: 0.59,
        },
        {
          claim: 'As-dame contre QQ+ et AK',
          hero: 'AcQd',
          villain: 'QQ+, AK',
          board: '',
          equity: 0.24,
        },
      ],
    },
    {
      id: 'cote-implicite',
      title: 'La cote implicite',
      summary: 'Savoir quand un tirage trop cher devient jouable grâce aux mises suivantes.',
      minutes: 7,
      requires: ['outs-et-tirages', 'cote-du-pot'],
      concepts: ['cote-implicite', 'tirages'],
      blocks: [
        {
          type: 'text',
          text: 'La cote du pot ne compte que l’argent déjà au milieu. Mais si votre tirage rentre, l’adversaire paiera peut-être encore une mise. Ce gain futur, c’est la **cote implicite**.',
        },
        {
          type: 'cards',
          hole: 'KhQh',
          board: '9h5h2cAd',
          caption:
            'Au turn, le pot fait 8 bb et l’adversaire mise 4 bb. Il faut 4 / 16 = 25 %. Neuf cœurs sur 46 cartes donnent environ 20 % : le prix immédiat est trop élevé.',
        },
        { type: 'title', text: 'Combien doit-on gagner en plus ?' },
        {
          type: 'list',
          items: [
            '**Total nécessaire** : montant à suivre ÷ chance de toucher. Ici 4 ÷ 0,196, soit environ 20,4 bb.',
            '**Pot après avoir suivi** : 8 + 4 + 4 = 16 bb.',
            '**Ce qui manque** : 20,4 − 16, soit environ 4,4 bb à gagner en moyenne à la rivière, chaque fois qu’un cœur tombe.',
          ],
        },
        {
          type: 'text',
          text: 'Dans un pot de 16 bb, 4,4 bb représentent une petite mise. Payer est donc raisonnable, si trois hypothèses tiennent : l’adversaire a assez de tapis, il paiera assez souvent, et la couleur vous donne la meilleure main.',
        },
        {
          type: 'text',
          text: 'Raisonnez en moyenne, sans compter tout le tapis adverse. Si vous pensez miser 10 bb à la rivière et être payé une fois sur deux, vous gagnez 5 bb de plus en moyenne, pas 10. Ici, cela suffirait de peu.',
        },
        {
          type: 'check',
          question: {
            prompt:
              'Même tirage, même prix, mais les 4 bb de l’adversaire sont tout son tapis. Il est votre seul adversaire. Que vaut la cote implicite ?',
            choices: [
              'Rien, il ne reste plus rien à gagner ensuite',
              'Environ 4,4 bb, comme avant',
              'Davantage, car il ne peut plus se coucher',
            ],
            answer: 0,
            why: 'À tapis, il ne mettra plus rien au pot. Seul le prix immédiat compte : 25 % nécessaires pour environ 20 % de chances de couleur.',
          },
        },
        { type: 'title', text: 'Quand elle augmente, quand elle s’inverse' },
        {
          type: 'list',
          items: [
            '**Main bien cachée** : un brelan avec votre petite paire se voit moins qu’une troisième carte de la même couleur au tableau. Vous serez payé plus souvent.',
            '**Petites paires** : vous floppez un brelan ou mieux environ 12 % du temps, une fois sur 8 ou 9. Il faut donc des tapis profonds pour que l’attente soit rentable.',
            '**Cote implicite inverse** : avec 6♥ 5♥, votre couleur peut rentrer et perdre contre une couleur plus haute. Vous touchez, et vous perdez un gros pot.',
          ],
        },
        {
          type: 'key',
          text: 'Il manque : (montant à suivre ÷ chance de toucher) − pot après avoir suivi. Demandez-vous si l’adversaire paiera vraiment cette somme.',
        },
      ],
      quiz: [
        {
          prompt:
            'Au turn, vous avez 8 outs, soit 17,4 %. Le pot fait 10 bb, l’adversaire mise 5 bb. Combien vous manque-t-il à gagner en moyenne à la rivière quand vous touchez ?',
          choices: ['Rien', 'Environ 4 bb', 'Environ 9 bb', 'Environ 29 bb'],
          answer: 2,
          why: '5 ÷ 0,174 donne environ 28,7 bb nécessaires. Le pot en contiendra 20 après votre paiement : il manque près de 9 bb.',
        },
        {
          prompt:
            'Il vous manque 8 bb à gagner à la rivière pour que payer soit rentable. Votre seul adversaire n’a plus que 3 bb derrière. Que faire de ce tirage ?',
          choices: [
            'Payer, car la cote implicite est bonne',
            'Se coucher',
            'Payer si vous êtes en position',
          ],
          answer: 1,
          why: 'Vous gagnerez au plus 3 bb de plus. La position aide à se faire payer, mais ne crée pas de tapis chez l’adversaire.',
        },
        {
          prompt:
            'Le tableau est J♥ 8♥ 2♣. Avec lequel de ces tirages risquez-vous le plus de toucher votre couleur et de perdre un gros pot ?',
          board: 'Jh8h2c',
          choices: ['A♥ 4♥', 'K♥ Q♥', '6♥ 5♥'],
          answer: 2,
          why: 'Avec 6♥ 5♥, vous perdez contre tout adversaire qui a deux cœurs dont un plus haut que le six. A♥ 4♥ fait la couleur maximale.',
        },
        {
          prompt: 'À tapis égaux, quand serez-vous le plus facilement payé ?',
          choices: [
            'Quand votre 5♣ 5♦ trouve un cinq sur K♠ 9♥ 5♠',
            'Quand la rivière amène un quatrième cœur au tableau et que vous avez l’as de cœur',
            'Quand le tableau montre 9-8-7-6 et que vous avez un dix',
          ],
          answer: 0,
          why: 'Un brelan avec une paire en main est invisible, et un roi adverse paiera volontiers. Quatre cœurs ou quatre cartes qui se suivent alertent tout le monde.',
        },
      ],
    },
    {
      id: 'compter-les-combos',
      title: 'Compter les combinaisons',
      summary: 'Peser les mains fortes et les bluffs adverses pour décider à la rivière.',
      minutes: 7,
      requires: ['lire-une-range', 'equite'],
      concepts: ['bluff-catch', 'cote-du-pot'],
      blocks: [
        {
          type: 'text',
          text: 'Dire « il a un brelan ou un bluff » ne suffit pas. Il faut savoir combien de façons il a d’avoir chaque main. Une combinaison, ou combo, est une paire de cartes précise : K♠ K♦ en est une, K♠ K♥ une autre.',
        },
        {
          type: 'table',
          head: ['Main', 'Sans information', 'Si vous voyez un as'],
          rows: [
            ['AA', '6', '3'],
            ['AK, toutes', '16', '12'],
            ['AK assortie', '4', '3'],
            ['AK dépareillée', '12', '9'],
          ],
          caption: 'Un as visible, dans votre main ou au tableau, retire des mains à l’adversaire.',
        },
        {
          type: 'list',
          items: [
            '**Deux rangs différents** : multipliez les cartes restantes. Trois as et quatre rois : 3 × 4 = 12.',
            '**Une paire** : 4 cartes restantes donnent 6 combos, 3 en donnent 3, 2 en donnent 1.',
          ],
        },
        {
          type: 'check',
          question: {
            prompt:
              'Le tableau montre un neuf et vous n’en avez pas. Combien de combos de 99 l’adversaire peut-il avoir ?',
            board: 'Ks9d4c',
            choices: ['6', '3', '1'],
            answer: 1,
            why: 'Il reste trois neuf : 9♠ 9♥, 9♠ 9♣ et 9♥ 9♣. Soit 3 combos.',
          },
        },
        { type: 'title', text: 'Décider à la rivière' },
        {
          type: 'cards',
          hole: 'KsQc',
          board: 'KhTd4c8s2d',
          caption:
            'L’adversaire mise le pot. Hypothèse : il joue ainsi KK, TT, 44, AK et le tirage manqué QJ, toujours et rien d’autre.',
        },
        {
          type: 'list',
          items: [
            '**Mains qui vous battent** : KK 1 combo (deux rois sont visibles), TT 3, 44 3, AK 2 × 4 = 8. Total : 15.',
            '**Bluffs** : QJ, trois dames et quatre valets. 3 × 4 = 12.',
            '**Équité** : 12 sur 27, soit 44 %. Une mise du pot demande 33 % : payer est rentable.',
          ],
        },
        {
          type: 'text',
          text: 'Remarquez le poids de chaque groupe. Les brelans font peur, mais ils ne représentent que 7 combos à eux trois. AK seule en représente 8, malgré le roi que vous tenez.',
        },
        {
          type: 'text',
          text: 'Changez l’hypothèse : s’il ne bluffe qu’avec QJ assortie, il reste 3 combos de bluff, car vous tenez la Q♣. L’équité tombe à 3 sur 18, soit 17 % : il faut se coucher. Le calcul est exact, mais la range reste une supposition.',
        },
        {
          type: 'key',
          text: 'Équité à la rivière = combos que vous battez ÷ total des combos. Retirez d’abord les cartes que vous voyez.',
        },
      ],
      quiz: [
        {
          prompt:
            'Vous avez A♠ Q♠ avant le flop. Combien de combos d’AK l’adversaire peut-il avoir ?',
          hole: 'AsQs',
          choices: ['16', '9', '8', '12'],
          answer: 3,
          why: 'Il reste trois as et quatre rois : 3 × 4 = 12, assorties et dépareillées confondues.',
        },
        {
          prompt: 'Combien de combos de QQ l’adversaire peut-il avoir sur ce tableau ?',
          hole: 'AcKc',
          board: 'QhQc7d',
          choices: ['1', '3', '6'],
          answer: 0,
          why: 'Deux dames sont au tableau. Il ne reste que Q♠ et Q♦, donc un seul combo.',
        },
        {
          prompt:
            'À la rivière, l’adversaire mise le pot avec 12 combos qui vous battent. À partir de combien de bluffs payer ne perd-il plus ?',
          choices: ['4 combos', '6 combos', '12 combos', '24 combos'],
          answer: 1,
          why: 'Il faut 33 % d’équité. Avec 6 bluffs sur 18 combos au total, vous y êtes exactement. Au-delà, payer gagne.',
        },
        {
          prompt:
            'Le tableau montre trois carreaux, sans l’as de carreau. Vous avez l’as de carreau et aucun autre carreau. Qu’en déduire ?',
          choices: [
            'L’adversaire a plus souvent une couleur',
            'Rien, une seule carte ne change pas le compte',
            'L’adversaire ne peut pas avoir la couleur à l’as',
          ],
          answer: 2,
          why: 'Vous tenez la carte qu’il lui faudrait. Toutes ses couleurs avec l’A♦ disparaissent, ce qui réduit aussi son total de couleurs.',
        },
      ],
      facts: [
        {
          claim: 'Paire de rois contre valeur et QJ, à la rivière',
          hero: 'KsQc',
          villain: 'KK, TT, 44, AK, QJ',
          board: 'KhTd4c8s2d',
          equity: 0.444,
          tolerance: 0.005,
        },
        {
          claim: 'Même tableau, bluffs réduits à QJ assortie',
          hero: 'KsQc',
          villain: 'KK, TT, 44, AK, QJs',
          board: 'KhTd4c8s2d',
          equity: 0.167,
          tolerance: 0.005,
        },
      ],
    },
  ],
};
