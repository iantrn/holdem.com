import { spot } from './build.ts';

/** Tirages et cote du pot. */
export const COTE = [
  spot({
    id: 'tirage-couleur-max-flop',
    title: 'Tirage couleur face à une mise d’un demi-pot',
    difficulty: 1,
    concepts: ['cote-du-pot', 'tirages'],
    hole: 'Ah9h',
    hero: 2,
    board: '8h4hKc',
    line: 'f f f r2.5 f c / x b2.75',
    villain: {
      seat: 0,
      range: 'KTo+, K9s+, 88, 44, AA, QTs, JTs, 76s, 65s, AQo, ATs',
      why: 'Mise de continuation du bouton avec rois, brelans, tirages et quelques as.',
    },
    objective: 'Comparer la cote offerte et vos chances d’améliorer.',
    options: [
      ['f', 'mistake', 'Vous abandonnez un pot où votre équité dépasse nettement le prix demandé.'],
      [
        'c',
        'best',
        'Il faut 25 % et vous avez davantage, sans compter les mises à venir si la couleur rentre.',
      ],
      [
        'r9',
        'ok',
        'Relancer en semi-bluff se défend : vous pouvez gagner tout de suite, et il reste neuf cœurs si on vous paie.',
      ],
    ],
    explanation:
      'Il faut suivre 2,75 bb pour un pot final de 11 bb, soit 25 % d’équité. Neuf cœurs donnent la couleur maximale, et un as peut suffire contre certaines mains. Payer est rentable tout de suite.',
    lessons: ['cote-du-pot', 'outs-et-tirages'],
  }),
  spot({
    id: 'tirage-bilateral-petite-mise-flop',
    title: 'Quinte par les deux bouts, un tiers du pot à payer',
    difficulty: 1,
    concepts: ['cote-du-pot', 'tirages', 'position'],
    hole: '8s7s',
    hero: 0,
    board: '9d6cQh',
    line: 'f f r2.5 c f f / b2.2',
    villain: {
      seat: 5,
      range:
        'AA, KK, QQ:0.5, JJ, TT, 99, 66, AKs, AKo, AQs, AQo, KQs, KQo, QJs, QTs, Q9s, QJo, QTo, A9s, T9s, KJs, KTs, JTs, AJs, A5s, A4s',
      why: 'Petite mise de continuation du joueur placé juste avant le bouton : dames, paires servies, brelans, mais aussi des hauteurs as ou roi.',
    },
    objective: 'Compter vos cartes utiles, puis comparer avec le prix.',
    options: [
      [
        'f',
        'mistake',
        'Vous renoncez à huit cartes qui donnent une quinte, pour un prix très bas. Il ne faut que 20 % d’équité et votre main en a nettement plus, avec la position pour la suite.',
      ],
      [
        'c',
        'best',
        'Les quatre 5 et les quatre 10 complètent votre quinte. Pour 2,2 bb, le prix est bon tout de suite, et vous parlerez en dernier au turn comme à la rivière.',
      ],
      [
        'r7',
        'ok',
        'Relancer en semi-bluff se défend : votre adversaire mise ici avec beaucoup de hauteurs qui se coucheront. Vous risquez en revanche une sur-relance qui vous chasserait de votre tirage.',
      ],
    ],
    explanation:
      'Le pot fait 6,5 bb, votre adversaire mise 2,2 bb. Vous payez 2,2 bb pour un pot final de 10,9 bb : il faut 20 % d’équité. Avec huit cartes utiles et deux cartes à venir, vous avez environ 34 % contre la range supposée. Une autre range changerait ce chiffre, mais la marge est large.',
    lessons: ['outs-et-tirages', 'cote-du-pot'],
  }),
  spot({
    id: 'tirage-bilateral-mise-pot-turn',
    title: 'Quinte par les deux bouts, une mise à hauteur du pot',
    difficulty: 2,
    concepts: ['cote-du-pot', 'cote-implicite', 'tirages'],
    hole: 'Tc9d',
    hero: 2,
    stacks: [40, 40, 40, 40, 40, 40],
    board: '8h7sKd2c',
    line: 'f f f r2.5 f c / x b2.75 c / x b11',
    villain: {
      seat: 0,
      range: 'AA, AKs, AKo, KQs, KQo, KJs, KJo, K8s, K7s, 88, 77, 22, JTs:0.5',
      why: 'Miser le pot au turn représente ici surtout un roi bien accompagné ou mieux.',
    },
    assumptions: ['Tapis de 40 bb au départ : il reste 23,75 bb derrière si vous payez.'],
    objective: 'Vérifier si les gains futurs peuvent combler un prix trop élevé.',
    options: [
      [
        'f',
        'best',
        'Une seule carte à venir et huit cartes utiles : environ 17 % de réussite pour un prix qui en demande 33 %. Le tapis restant est trop court pour combler cet écart.',
      ],
      [
        'c',
        'mistake',
        'Le tirage est le même qu’au flop, pas le prix. Même en gagnant tout le tapis adverse à chaque quinte, vous perdriez encore de l’argent en moyenne.',
      ],
      [
        'r34.75',
        'mistake',
        'Pour rentabiliser ce tapis, le bouton devrait se coucher presque une fois sur deux. La range supposée contient surtout des rois et des brelans, qui paieront bien plus souvent.',
      ],
    ],
    explanation:
      'Vous payez 11 bb pour un pot final de 33 bb : il faut 33 %. Votre équité tourne autour de 18 % contre la range supposée. Quand la quinte rentre, vous gagnez au mieux 22 bb déjà au pot et 23,75 bb derrière. Cela ne compense pas les 11 bb perdus plus de quatre fois sur cinq.',
    lessons: ['cote-du-pot', 'cote-implicite'],
  }),
  spot({
    id: 'tirage-ventral-tapis-profonds-turn',
    title: 'Quatre cartes utiles et 200 bb de tapis',
    difficulty: 4,
    concepts: ['cote-implicite', 'tirages', 'position'],
    hole: '7s6s',
    hero: 0,
    stacks: [200, 200, 200, 200, 200, 200],
    board: 'Ad4c3sKh',
    line: 'f f r2.5 c f f / b2.2 c / b3',
    villain: {
      seat: 5,
      range: 'AKs, AKo, AQs, AQo, AJs, AJo, ATs, ATo, A4s, A3s, KK, 44, 33, KQs, QJs, JTs',
      why: 'Deux petites mises du CO : beaucoup d’as, quelques doubles paires et brelans, peu de bluffs.',
    },
    assumptions: ['Le CO paie volontiers une mise à la rivière avec un bon as.'],
    objective:
      'Estimer ce qu’il faut gagner plus tard pour justifier un prix trop cher maintenant.',
    options: [
      [
        'c',
        'best',
        'Un 5 vous donne la meilleure main possible, bien cachée. Avec plus de 190 bb derrière, la position et des as en face, gagner 18 bb de plus à la rivière est réaliste.',
      ],
      [
        'f',
        'ok',
        'Se coucher reste raisonnable : la cote directe ne suffit pas. Si vous pensez que le CO s’arrêtera de payer dès qu’un 5 tombe, c’est même la meilleure décision.',
      ],
      [
        'r14',
        'mistake',
        'Contre une range pleine d’as qui paient, votre bluff passe rarement. Vous gonflez le pot avec quatre cartes utiles et risquez une sur-relance, alors que le prix demandé était faible.',
      ],
    ],
    explanation:
      'Payer 3 bb pour un pot final de 16,9 bb demande 18 % d’équité. Vous en avez environ 11 % contre la range supposée. Un 5 arrive environ une fois sur 11,5. Pour rentrer dans vos frais, il faut gagner près de 31,5 bb à chaque réussite : 13,9 sont déjà au pot, il en manque environ 18.',
    lessons: ['cote-implicite', 'outs-et-tirages'],
  }),
  spot({
    id: 'double-tirage-face-tapis-turn',
    title: 'Double tirage, et l’adversaire met à tapis',
    difficulty: 3,
    concepts: ['cote-du-pot', 'tirages', 'tapis-court'],
    hole: 'QhJh',
    hero: 0,
    stacks: [28, 28, 28, 28, 28, 28],
    board: 'Th9h2c3s',
    line: 'f f f r2.5 f c / x b2.5 r9 c / b16.5',
    villain: {
      seat: 2,
      range: 'T9s, T9o, 99, 22, ATo, KTo, 8h7h, 7h6h, Kh8h, Ah8h, Ah7h',
      why: 'Relance au flop puis tapis : doubles paires, brelans, dix bien accompagnés et tirages.',
    },
    assumptions: ['Tapis de 28 bb au départ : payer met tout votre tapis au milieu.'],
    objective: 'Faire le calcul exact quand il n’y a plus aucune mise à venir.',
    options: [
      [
        'c',
        'best',
        'Neuf cœurs, plus trois rois et trois 8 hors cœur : quinze cartes complètent votre main. C’est environ une chance sur trois avant même de compter vos paires, pour un prix de 29 %.',
      ],
      [
        'f',
        'mistake',
        'Vous n’avez pas encore de paire, mais ce n’est pas la question. Le prix demande 29 % et votre double tirage fait mieux en moyenne. Même face à un brelan, il reste au niveau du prix.',
      ],
    ],
    explanation:
      'Le pot atteint 40 bb après la mise de 16,5 bb. Vous payez 16,5 bb pour un total de 56,5 bb : il faut 29 %. Contre la range supposée, votre équité approche 41 %, car une dame ou un valet suffit parfois aussi. Tout le monde est à tapis : la décision se règle par ce seul calcul.',
    lessons: ['outs-et-tirages', 'cote-du-pot'],
  }),
  spot({
    id: 'petit-tirage-couleur-tableau-trois-coeurs',
    title: 'Un petit cœur sur un tableau à trois cœurs',
    difficulty: 4,
    concepts: ['cote-implicite', 'tirages', 'texture'],
    hole: '6h6s',
    hero: 2,
    board: 'KhJh4h9c',
    line: 'r2.5 f f f f c / x b1.8 c / x b6.5',
    villain: {
      seat: 3,
      range:
        'AA, KK, QQ, JJ, 99, AKs, AKo, KQs, KQo, KJs, KJo, AhQs, AhQd, AhQc, AhTh, Ah9h, Ah8h, Ah7h, QhTh, AhTs, AhTd, AhTc',
      why: 'UTG ouvre serré et mise deux fois : rois, grosses paires, couleurs déjà faites et as de cœur.',
    },
    objective: 'Distinguer une carte qui améliore votre main d’une carte qui la rend gagnante.',
    options: [
      [
        'f',
        'best',
        'Vos cœurs ne donnent qu’une couleur au 6, battue par tout cœur plus haut. Le prix est déjà trop cher, et les mises suivantes vous coûteront surtout quand vous serez battu.',
      ],
      [
        'c',
        'mistake',
        'Compter neuf cœurs et deux 6 surestime votre main. Une partie de ces cartes vous laisse battu, et une couleur au 6 ne gagne presque rien de plus quand elle est bonne.',
      ],
      [
        'r20',
        'mistake',
        'UTG a une range forte et garde beaucoup de mains avec un gros cœur. Il se couchera trop peu, et vous serez mal placé chaque fois qu’il paiera.',
      ],
    ],
    explanation:
      'Il faut payer 6,5 bb pour un pot final de 22,1 bb, soit 29 % d’équité. Contre la range supposée, vous en avez environ 21 %. Les mises futures aggravent le problème : si un quatrième cœur tombe, un roi sans cœur ralentit, alors qu’un gros cœur continue. C’est la cote implicite inverse.',
    lessons: ['cote-implicite', 'outs-et-tirages'],
  }),
];
