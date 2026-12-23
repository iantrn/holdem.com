import type { Course } from '../types.ts';

export const PREFLOP: Course = {
  id: 'preflop',
  title: 'Avant le flop',
  level: 'Débutant',
  summary: 'Choisir quelles mains jouer, depuis quelle place, et répondre à une relance.',
  lessons: [
    {
      id: 'choisir-ses-mains',
      title: 'Choisir ses mains de départ',
      summary: 'Décider d’ouvrir ou de se coucher quand personne n’a encore relancé.',
      minutes: 6,
      requires: ['positions', 'classement-des-mains'],
      concepts: ['ouverture', 'position'],
      blocks: [
        {
          type: 'text',
          text: 'La plupart des mains de départ se couchent. Depuis UTG, notre charte n’en ouvre que 16 %. Depuis le bouton, elle monte à 44 %, parce qu’il ne reste que deux joueurs à parler et que vous aurez la position ensuite.',
        },
        { type: 'title', text: 'Ce qui fait une bonne main' },
        {
          type: 'list',
          items: [
            '**Une paire** gagne souvent sans amélioration : 7♥ 7♦ a 55 % d’équité, c’est-à-dire de part du pot, face à A♠ K♦.',
            '**Des cartes hautes** font de meilleures paires, avec un meilleur kicker.',
            '**Deux cartes assorties** (même couleur) ajoutent quelques points : face à A♥ K♣, J♠ T♠ a 41 % d’équité, J♠ T♦ seulement 37 %.',
            '**Deux cartes proches**, comme 9-8, font plus de quintes que 9-3.',
          ],
        },
        {
          type: 'cards',
          hole: 'AhQc',
          rival: 'AsKd',
          caption:
            'A♥ Q♣ n’a que 26 % d’équité ici. Si un as tombe, les deux joueurs ont la même paire et le roi l’emporte. On dit que A-Q est dominée.',
        },
        {
          type: 'range',
          chart: 'ouverture-utg',
          caption:
            'Ouvrir depuis UTG. Les cases AKs, AQs, etc. sont assorties (s), les cases AKo, AQo, etc. dépareillées (o).',
        },
        {
          type: 'check',
          question: {
            prompt:
              'Vous avez A♠ 9♦ depuis UTG, où la charte ouvre les as dépareillés à partir de A-T. Que faire ?',
            hole: 'As9d',
            choices: ['Relancer à 2,5 bb', 'Suivre 1 bb', 'Se coucher'],
            answer: 2,
            why: 'A-9 dépareillée est sous le seuil. Cinq joueurs parlent encore, et beaucoup de mains qui vous paieraient la dominent.',
          },
        },
        {
          type: 'range',
          chart: 'ouverture-btn',
          caption: 'Ouvrir depuis le bouton. A♠ 9♦ s’ouvre ici, et dès le CO.',
        },
        {
          type: 'text',
          text: 'Une erreur courante consiste à jouer tous les as. Depuis UTG, A♠ 4♦ se couche : si un as tombe, vous payez souvent une meilleure paire d’as. A♠ 4♠ s’ouvre, parce qu’elle peut aussi faire la plus haute couleur.',
        },
        {
          type: 'text',
          text: 'Nos chartes proposent de relancer ou de se coucher, sans simplement suivre 1 bb. Relancer peut gagner les blindes tout de suite et rend la suite plus lisible. Suivre n’est pas toujours une faute, mais demande plus d’expérience. **Hypothèses** : 6 joueurs, 100 bb, ouverture à 2,5 bb (3 bb depuis la petite blinde).',
        },
        {
          type: 'key',
          text: 'Personne n’a relancé ? Regardez votre place, puis votre main. Peu de mains en début de parole, beaucoup plus au bouton.',
        },
      ],
      quiz: [
        {
          prompt:
            'Vous êtes UTG avec K♠ T♦. La charte y ouvre KJo et KQo parmi les rois dépareillés. Que faire ?',
          hole: 'KsTd',
          choices: ['Relancer à 2,5 bb', 'Se coucher', 'Suivre 1 bb pour voir le flop'],
          answer: 1,
          why: 'K-T dépareillée est hors charte depuis UTG et HJ. Elle s’ouvre à partir du CO, quand moins de joueurs restent à parler.',
        },
        {
          prompt: 'Selon nos chartes, depuis quelles positions ouvre-t-on 7♦ 6♦ ?',
          hole: '7d6d',
          choices: [
            'Toutes, y compris UTG',
            'Le bouton seulement',
            'HJ, CO, bouton et petite blinde',
          ],
          answer: 2,
          why: '7-6 assortie entre dans la charte à partir de HJ. Depuis UTG, les plus petits connecteurs assortis ouverts sont 9-8.',
        },
        {
          prompt: 'Pourquoi A-Q est-elle si mal placée face à A-K ?',
          choices: [
            'Les deux mains partagent l’as, et le roi gagne la comparaison suivante',
            'A-Q ne peut pas faire de quinte',
            'A-K touche une paire beaucoup plus souvent',
          ],
          answer: 0,
          why: 'Toucher l’as n’aide presque pas A-Q, puisque l’adversaire a la même paire avec un meilleur kicker. Il lui faut surtout une dame.',
        },
        {
          prompt:
            'UTG a déjà relancé. Vous êtes au bouton. La charte d’ouverture s’applique-t-elle ?',
          choices: [
            'Oui, avec les mêmes mains',
            'Non, elle suppose que personne n’a relancé',
            'Oui, à condition de relancer plus cher',
          ],
          answer: 1,
          why: 'La range d’UTG est déjà forte. Il faut donc des mains plus solides que pour ouvrir : une autre charte couvre cette situation.',
        },
      ],
      facts: [
        {
          claim: 'Paire de sept contre as-roi dépareillés',
          hero: '7h7d',
          villain: 'AsKd',
          board: '',
          equity: 0.55,
        },
        {
          claim: 'Valet-dix assortis contre as-roi',
          hero: 'JsTs',
          villain: 'AhKc',
          board: '',
          equity: 0.41,
        },
        {
          claim: 'Valet-dix dépareillés contre as-roi',
          hero: 'JsTd',
          villain: 'AhKc',
          board: '',
          equity: 0.37,
        },
        {
          claim: 'As-dame dominée par as-roi',
          hero: 'AhQc',
          villain: 'AsKd',
          board: '',
          equity: 0.26,
        },
      ],
    },
    {
      id: 'lire-une-range',
      title: 'Lire une range',
      summary: 'Lire une grille de mains et la notation abrégée des ranges.',
      minutes: 6,
      requires: ['choisir-ses-mains'],
      concepts: ['ouverture'],
      blocks: [
        {
          type: 'text',
          text: 'Vous ne connaissez pas les cartes de votre adversaire. Vous pouvez en revanche lister les mains qu’il jouerait de cette façon : c’est sa **range**. On raisonne sur l’ensemble, pas sur une main devinée.',
        },
        { type: 'title', text: 'La grille' },
        {
          type: 'text',
          text: 'La grille compte 169 cases. Les paires occupent la diagonale. Au-dessus se trouvent les mains assorties (s), en dessous les mains dépareillées (o). Toutes les cases ne pèsent pas pareil : une paire représente 6 combinaisons de cartes, une main assortie 4, une main dépareillée 12. Le total est de 1 326.',
        },
        {
          type: 'table',
          head: ['Notation', 'Mains comprises'],
          rows: [
            ['77+', 'Toutes les paires de 77 à AA'],
            ['22-66', 'Les paires de 22 à 66'],
            ['ATs+', 'ATs, AJs, AQs, AKs'],
            ['KTo+', 'KTo, KJo, KQo'],
            ['A2s-A5s', 'A2s, A3s, A4s, A5s'],
            ['AK', 'AKs et AKo'],
          ],
          caption: 'Avec le signe +, la grande carte reste fixe et la petite monte.',
        },
        {
          type: 'check',
          question: {
            prompt: 'Que désigne T8s+ ?',
            choices: [
              'T8s et T9s',
              'T8s, J9s, QTs et KJs',
              'Toutes les mains assorties plus fortes que T8s',
            ],
            answer: 0,
            why: 'Le dix reste fixe. Seule la petite carte monte, de huit à neuf, sans atteindre le dix.',
          },
        },
        {
          type: 'range',
          range: '99+, ATs+, KQs, AJo+',
          caption:
            'La range « 99+, ATs+, KQs, AJo+ » : 36 combinaisons de paires, 16 d’as assortis, 4 de KQs et 36 d’as dépareillés. Total 92, soit 7 % des mains.',
        },
        { type: 'title', text: 'S’en servir pendant la main' },
        {
          type: 'text',
          text: 'Partez de la charte de la position adverse. Un joueur qui ouvre UTG selon notre charte peut avoir A♥ K♣ ou 5♠ 5♦, mais pas K♠ 7♦. À chaque action, retirez les mains qui auraient joué autrement. S’il fait parole sur un flop comme K♣ 9♠ 4♦, ses mains les plus fortes deviennent moins probables, sans disparaître. C’est une estimation : elle dépend de votre idée du joueur, et un adversaire réel ne suit pas forcément une charte.',
        },
        {
          type: 'cards',
          hole: 'KhQd',
          board: 'Kc9s4d',
          caption:
            'UTG a ouvert. Sa range contient des mains qui vous battent (AA, AK, 99) et d’autres que vous battez (TT, KJ, AQ). Pensez aux deux groupes.',
        },
        {
          type: 'key',
          text: 'Paire : 6 combinaisons. Assortie : 4. Dépareillée : 12. Pensez en ensemble de mains, puis réduisez-le à chaque action.',
        },
      ],
      quiz: [
        {
          prompt: 'Combien de combinaisons contient AJo+ ?',
          choices: ['12', '24', '36', '48'],
          answer: 2,
          why: 'AJo, AQo et AKo : trois mains dépareillées de 12 combinaisons chacune, soit 36.',
        },
        {
          prompt: 'Où se trouve 87o dans la grille ?',
          choices: ['En dessous de la diagonale', 'Sur la diagonale', 'Au-dessus de la diagonale'],
          answer: 0,
          why: 'Le « o » signifie dépareillée. Ces mains sont sous la diagonale, et 87s occupe la case symétrique au-dessus.',
        },
        {
          prompt:
            'Un joueur a la range QQ+, AK. Qu’a-t-il le plus souvent, avant de voir vos cartes ?',
          choices: ['AK, car elle compte 16 combinaisons', 'Une paire', 'Autant l’un que l’autre'],
          answer: 1,
          why: 'QQ, KK et AA font 3 × 6 = 18 combinaisons. AK en fait 4 + 12 = 16. Les paires sont donc légèrement plus fréquentes.',
        },
        {
          prompt:
            'Votre adversaire a ouvert UTG en suivant notre charte. Quelle main pouvez-vous écarter ?',
          choices: ['55', 'A2s', 'JTs', 'Q9o'],
          answer: 3,
          why: 'La charte UTG contient 55+, A2s+ et JTs. Ses mains dépareillées commencent toutes par un as ou un roi : Q9o est à écarter.',
        },
      ],
    },
    {
      id: 'defendre-sa-blinde',
      title: 'Défendre sa blinde',
      summary: 'Choisir entre payer, sur-relancer et se coucher depuis les blindes.',
      minutes: 7,
      requires: ['positions', 'lire-une-range'],
      concepts: ['defense-blindes', 'cote-du-pot'],
      blocks: [
        {
          type: 'text',
          text: 'En grosse blinde, vous avez déjà engagé 1 bb. Face à une ouverture, vous payez donc moins cher que les autres pour voir le flop, et vous parlez en dernier préflop. En échange, vous jouerez la suite hors de position, sauf contre la petite blinde.',
        },
        { type: 'title', text: 'Le prix' },
        {
          type: 'text',
          text: 'Le bouton ouvre à 2,5 bb et la petite blinde se couche. Vous ajoutez 1,5 bb pour un pot final de 5,5 bb : il vous faut environ 27 % du pot en moyenne. C’est peu, mais ce chiffre ne suffit pas. 7♣ 2♦ a 30 % d’équité face à la range d’ouverture du bouton, et notre charte la couche. Hors de position avec une main faible, vous serez souvent poussé à abandonner avant l’abattage.',
        },
        {
          type: 'range',
          chart: 'bb-face-btn',
          caption: 'Grosse blinde face au bouton. Vous continuez avec 46 % des mains.',
        },
        {
          type: 'check',
          question: {
            prompt:
              'Vous avez Q♠ 7♠ en grosse blinde. Le bouton ouvre à 2,5 bb. Que dit la charte ?',
            hole: 'Qs7s',
            choices: ['Payer', 'Sur-relancer', 'Se coucher'],
            answer: 0,
            why: 'La charte paie de Q4s à Q9s. La range du bouton est large et votre main peut faire une couleur.',
          },
        },
        {
          type: 'text',
          text: 'Le partage suit une logique simple. On sur-relance les mains les plus fortes, comme TT+ et AJo+, avec quelques petits as assortis en bluff. On paie les mains moyennes qui peuvent toucher un bon flop, comme 22 à 99. On couche le reste.',
        },
        {
          type: 'range',
          chart: 'bb-face-debut',
          caption:
            'Grosse blinde face à UTG ou HJ. Même prix, mais 18 % des mains seulement : Q♠ 7♠ se couche ici.',
        },
        {
          type: 'text',
          text: '**En petite blinde**, vous n’avez engagé que 0,5 bb et la grosse blinde parle encore après vous. Nos chartes n’y paient jamais une ouverture : sur-relancer ou se coucher. C’est un choix de simplicité, pas la seule façon correcte de jouer.',
        },
        {
          type: 'text',
          text: '**Hypothèses** : 6 joueurs, 100 bb, ouverture à 2,5 bb. Face à une ouverture à 4 bb, il faut ajouter 3 bb pour un pot final de 8,5 bb, soit 35 %. Défendez alors nettement moins de mains.',
        },
        {
          type: 'key',
          text: 'Plus l’ouverture vient de tard et moins elle est chère, plus vous défendez la grosse blinde. Le prix compte, la position aussi.',
        },
      ],
      quiz: [
        {
          prompt:
            'Vous avez 6♠ 5♠ en petite blinde. Le bouton ouvre à 2,5 bb. La charte y sur-relance T9s, mais aucun connecteur assorti plus petit. Que faire ?',
          hole: '6s5s',
          choices: ['Payer 2 bb', 'Sur-relancer à 10 bb', 'Se coucher'],
          answer: 2,
          why: '6-5 assortie n’est pas dans la charte, qui ne paie jamais depuis la petite blinde. En grosse blinde, la même main se paierait.',
        },
        {
          prompt:
            'Le bouton ouvre à 4 bb au lieu de 2,5 bb. Comment ajuster votre défense en grosse blinde ?',
          choices: [
            'Défendre plus de mains, car le pot est plus gros',
            'Défendre moins de mains, car le prix est moins bon',
            'Garder les mêmes mains, car vos cartes n’ont pas changé',
          ],
          answer: 1,
          why: 'Le pot grossit, mais ce que vous devez ajouter grossit plus vite : 35 % nécessaires au lieu de 27 %.',
        },
        {
          prompt: 'Selon nos chartes, contre quelle ouverture payez-vous K♣ 9♦ en grosse blinde ?',
          hole: 'Kc9d',
          choices: [
            'Contre UTG, le CO et le bouton',
            'Contre le CO et le bouton, pas contre UTG',
            'Contre le bouton, pas contre le CO ni UTG',
          ],
          answer: 2,
          why: 'Face au bouton, la charte paie à partir de K8o. Face au CO, il faut au moins KTo, et face à UTG, KQo.',
        },
        {
          prompt:
            'La petite blinde ouvre à 3 bb et tous les autres sont couchés. Quel avantage avez-vous en grosse blinde ?',
          choices: [
            'Vous parlerez en dernier jusqu’à la rivière',
            'La petite blinde a forcément une main faible',
            'Vous pouvez voir le flop sans rien ajouter',
          ],
          answer: 0,
          why: 'Contre la petite blinde, c’est vous qui avez la position après le flop. Vous devez tout de même ajouter 2 bb pour payer.',
        },
      ],
      facts: [
        {
          claim: 'Sept-deux dépareillés contre la range d’ouverture du bouton',
          hero: '7c2d',
          villain:
            '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 53s+, 43s, A2o+, K8o+, Q9o+, J9o+, T9o, 98o',
          board: '',
          equity: 0.3,
        },
      ],
    },
    {
      id: 'sur-relancer',
      title: 'Sur-relancer',
      summary: 'Relancer une ouverture avec les bonnes mains et la bonne taille.',
      minutes: 7,
      requires: ['actions-et-relances', 'defendre-sa-blinde'],
      concepts: ['sur-relance', 'valeur', 'bluff'],
      blocks: [
        {
          type: 'text',
          text: 'Un joueur ouvre, vous relancez : c’est une **sur-relance**, souvent appelée 3-bet. Elle peut gagner le pot tout de suite, ou construire un gros pot quand vous avez une main forte.',
        },
        { type: 'title', text: 'Deux raisons de le faire' },
        {
          type: 'list',
          items: [
            '**Pour la valeur** : avec QQ, KK ou AA, vous voulez être payé par des mains moins fortes.',
            '**En bluff** : avec quelques mains un peu trop faibles pour payer avec profit, vous cherchez surtout à faire coucher l’ouvreur.',
          ],
        },
        {
          type: 'cards',
          hole: 'Ah5h',
          caption:
            'Un bluff classique. Votre as réduit les mains fortes adverses : AA passe de 6 à 3 combinaisons, AK de 16 à 12. Et si l’on vous paie, la main peut encore faire quinte ou couleur.',
        },
        {
          type: 'range',
          chart: 'position-face-debut',
          caption:
            'HJ, CO ou bouton face à une ouverture d’UTG ou de HJ. On sur-relance QQ+, AQs+, A5s, KQs et AKo, et on paie d’autres mains solides.',
        },
        {
          type: 'check',
          question: {
            prompt:
              'Le CO ouvre à 2,5 bb. Vous avez Q♥ Q♣ au bouton. Quelle action suit nos chartes ?',
            hole: 'QhQc',
            choices: [
              'Sur-relancer à 4 bb, le minimum',
              'Sur-relancer à environ 7,5 bb',
              'Mettre 100 bb à tapis',
            ],
            answer: 1,
            why: 'Avec une main forte en position, on vise environ trois fois l’ouverture. Le minimum offre un trop bon prix, et le tapis fait fuir presque tout ce que vous battez.',
          },
        },
        {
          type: 'table',
          head: ['Votre situation', 'Taille', 'Face à 2,5 bb'],
          rows: [
            ['En position', 'Environ 3 fois l’ouverture', '7,5 bb'],
            ['Hors de position', 'Environ 4 fois l’ouverture', '10 bb'],
          ],
          caption:
            'Repères pour 100 bb. Hors de position, on demande plus cher pour compenser le désavantage de parler en premier.',
        },
        {
          type: 'text',
          text: 'Le pot grossit vite. Vous sur-relancez à 10 bb depuis la grosse blinde et le bouton paie : le pot fait 20,5 bb au flop, contre 5,5 bb si vous aviez simplement payé. Vos erreurs coûteront plus cher ensuite.',
        },
        { type: 'title', text: 'Si l’ouvreur relance encore' },
        {
          type: 'text',
          text: 'Cette nouvelle relance s’appelle un 4-bet. À 100 bb, notre charte met à tapis KK+ et AK, paie JJ, QQ et AQs, et couche le reste. A♥ 5♥ a rempli son rôle : elle n’a que 30 % d’équité face à QQ+ et AK. Contre un joueur qui bluffe souvent ici, on peut continuer plus large. Contre un joueur qui ne se couche jamais, oubliez les bluffs.',
        },
        {
          type: 'key',
          text: 'Sur-relancez vos mains fortes et quelques bluffs comme A5s. Trois fois l’ouverture en position, quatre fois hors de position.',
        },
      ],
      quiz: [
        {
          prompt:
            'Vous êtes en grosse blinde et sur-relancez une ouverture du bouton à 2,5 bb. Quelle taille suit notre repère ?',
          choices: ['5 bb', '7,5 bb', '10 bb', '25 bb'],
          answer: 2,
          why: 'Contre le bouton, vous serez hors de position : environ quatre fois l’ouverture, soit 10 bb. Le repère de 7,5 bb vaut en position.',
        },
        {
          prompt:
            'Vous sur-relancez T♠ T♦ depuis la grosse blinde face au CO. Il relance encore. Que dit la charte à 100 bb ?',
          hole: 'TsTd',
          choices: ['Se coucher', 'Payer', 'Mettre à tapis'],
          answer: 0,
          why: 'La charte ne continue qu’avec JJ+, AQs et AK. Un 4-bet représente en général une range très forte. Contre un joueur qui en abuse, continuer se défend.',
        },
        {
          prompt: 'Que cherche une sur-relance pour la valeur ?',
          choices: [
            'À faire coucher toutes les mains adverses',
            'À voir le flop pour moins cher',
            'À être payée par des mains moins fortes',
          ],
          answer: 2,
          why: 'Avec AA, si tout le monde se couche, vous gagnez peu. Vous gagnez davantage quand une main dominée continue.',
        },
        {
          prompt:
            'Avec un as en main, combien de combinaisons d’AA reste-t-il à votre adversaire ?',
          choices: ['6', '3', '1', '4'],
          answer: 1,
          why: 'Il reste trois as, qui forment trois paires possibles. C’est l’un des intérêts de bluffer avec A5s.',
        },
      ],
      facts: [
        {
          claim: 'As-cinq assortis contre QQ+ et AK',
          hero: 'Ah5h',
          villain: 'QQ+, AK',
          board: '',
          equity: 0.3,
        },
      ],
    },
  ],
};
