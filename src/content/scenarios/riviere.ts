import { spot } from './build.ts';

/** Décisions à la rivière. */
export const RIVER_SPOTS = [
  spot({
    id: 'riviere-dame-neuf-troisieme-mise',
    title: 'Dame-neuf après deux paiements',
    difficulty: 3,
    concepts: ['valeur', 'taille-de-mise'],
    hole: 'Qc9c',
    hero: 0,
    board: 'Qh8s4d2c6h',
    line: 'f f f r2.5 f c / x b1.8 c / x b6.5 c / x',
    villain: {
      seat: 2,
      range: 'QTo, QJo, Q5s, Q7s, Q8s, Q6s, Q4s, A8s, K8s, J8s, T8s, 99',
      why: 'Mains qui paieraient un tiers du pot : dames de toutes sortes, 8 et paire de 9.',
    },
    assumptions: ['La range indiquée est celle qui paie une petite mise.'],
    objective: 'Vérifier que des mains moins bonnes paient assez souvent.',
    options: [
      [
        'b7',
        'best',
        'Un tiers du pot peut être payé par un 8, une paire de 9 ou une dame plus faible. Vous êtes devant un peu plus d’une fois sur deux quand on vous paie.',
      ],
      [
        'x',
        'ok',
        'La marge de cette mise est mince : montrer votre main gratuitement se défend. Contre un adversaire qui paie peu ou relance beaucoup à la rivière, c’est même préférable.',
      ],
      [
        'b22',
        'mistake',
        'À hauteur du pot, les 8 et les petites dames se couchent. Les mains qui restent sont surtout dame-valet, dame-dix et les doubles paires, qui vous battent.',
      ],
    ],
    explanation:
      'Le pot fait 22,1 bb. Quand vous misez en dernier, il faut gagner plus d’une fois sur deux parmi les mains qui paient. Contre la range supposée face à 7 bb, vous en battez environ 54 %. Le gain est réel mais petit. Une taille plus grosse retire les mains faibles et renverse ce rapport.',
    lessons: ['miser-pour-la-valeur', 'taille-des-mises'],
  }),
  spot({
    id: 'riviere-couleur-as-choix-taille',
    title: 'Couleur à l’as : combien miser ?',
    difficulty: 2,
    concepts: ['valeur', 'taille-de-mise'],
    hole: 'As5s',
    hero: 0,
    board: 'Ks9s4h2d7s',
    line: 'f f f r2.5 f c / x b3 c / x b7.5 c / x',
    assumptions: [
      'La grosse blinde a payé deux mises : rois, neufs et tirages composent sa range.',
    ],
    objective: 'Choisir la taille qui rapporte le plus avec une main imbattable.',
    options: [
      [
        'b20',
        'best',
        'Environ trois quarts du pot : un roi peut encore payer et une couleur plus petite paiera presque toujours. C’est un bon équilibre entre montant et fréquence de paiement.',
      ],
      [
        'b40',
        'ok',
        'La surmise vise les couleurs inférieures et les meilleures doubles paires. Elle est payée moins souvent, mais bien plus cher. Contre un adversaire curieux, elle peut même rapporter davantage.',
      ],
      [
        'b6',
        'mistake',
        'Moins d’un quart du pot est payé souvent, mais rapporte peu. Pour égaler une mise de 20 bb, elle devrait être payée plus de trois fois plus souvent.',
      ],
      [
        'x',
        'mistake',
        'Vous parlez en dernier : votre parole termine le coup. Aucune main ne peut vous battre, donc chaque mise payée est un gain que vous abandonnez ici.',
      ],
    ],
    explanation:
      'Le pot fait 26,5 bb et vous avez la meilleure main possible. Seule compte la moyenne : montant multiplié par fréquence de paiement. Une mise de 20 bb payée quatre fois sur dix rapporte 8 bb en moyenne. Une mise de 6 bb rapporte au plus 6 bb, même payée à chaque fois.',
    lessons: ['taille-des-mises', 'miser-pour-la-valeur'],
  }),
  spot({
    id: 'riviere-as-de-coeur-sans-couleur',
    title: 'L’as de cœur en main, mais pas la couleur',
    difficulty: 4,
    concepts: ['bluff', 'taille-de-mise'],
    hole: 'AhJc',
    hero: 0,
    board: 'Kh8h4c2h5s',
    line: 'f f f r2.5 f c / x b3 c / x b7.5 c / x',
    villain: {
      seat: 2,
      range: 'K9s, K9o, KTo, KJo, K2s-K7s, 99, A8s, Th9h, 7h6h, Qh9h, Jh9h, 9h7h',
      why: 'Après deux paiements : surtout des rois, une paire de 9, quelques 8 et des couleurs sans l’as.',
    },
    assumptions: ['L’adversaire est capable de coucher un roi face à une troisième mise.'],
    objective: 'Utiliser une carte clé de votre main pour raconter une histoire crédible.',
    options: [
      [
        'b18',
        'best',
        'Votre as de cœur empêche l’adversaire d’avoir la couleur maximale, et vous pourriez l’avoir. Les rois sans cœur souffrent face à une troisième mise sérieuse.',
      ],
      [
        'x',
        'ok',
        'Renoncer se défend, surtout si l’adversaire couche rarement un roi. Votre hauteur as ne gagnera presque jamais à l’abattage, mais vous ne risquez rien de plus.',
      ],
      [
        'b6',
        'mistake',
        'Moins d’un quart du pot ne met aucune pression : un roi, un 8 ou une paire de 9 paieront sans hésiter. Vous perdez 6 bb la plupart du temps.',
      ],
    ],
    explanation:
      'Le pot fait 26,5 bb. Miser 18 bb devient rentable si l’adversaire se couche plus de 40 % du temps. Sa range supposée contient environ 45 rois pour seulement cinq couleurs. Votre as de cœur retire les plus fortes. Si vous pensez qu’il ne couche pas un roi, la parole devient la bonne ligne.',
    lessons: ['bluffer', 'compter-les-combos'],
  }),
  spot({
    id: 'riviere-tirage-pique-manque',
    title: 'Votre tirage à pique n’est pas rentré',
    difficulty: 3,
    concepts: ['bluff', 'tirages'],
    hole: 'QsJs',
    hero: 0,
    board: 'Ks9s4d2h5c',
    line: 'f f f r2.5 f c / x b3 c / x b7.5 c / x',
    assumptions: ['Cet adversaire a payé deux fois et couche rarement une paire à la rivière.'],
    objective: 'Savoir quand une troisième mise n’a plus assez de chances de réussir.',
    options: [
      [
        'x',
        'best',
        'Votre main ne gagnera pas souvent, mais une perte évitée compte autant qu’un gain. Vous tenez deux piques : les tirages manqués qui se seraient couchés sont donc moins nombreux en face.',
      ],
      [
        'b18',
        'mistake',
        'Il faudrait faire coucher plus de 40 % des mains à un adversaire qui paie volontiers avec une paire. Contre un joueur plus prudent, ce bluff serait envisageable.',
      ],
      [
        'b7',
        'mistake',
        'Une petite mise coûte moins cher, mais elle offre un prix excellent à toutes les paires. Face à ce profil, elle sera payée presque à chaque fois.',
      ],
    ],
    explanation:
      'Le pot fait 26,5 bb. Un bluff de 18 bb doit réussir plus de 40 % du temps. La range qui a payé deux fois contient surtout des rois et des neufs, et votre dame-valet de pique retire des tirages manqués qui se seraient couchés. Avec cet adversaire, la parole coûte moins cher.',
    lessons: ['bluffer', 's-adapter-aux-profils'],
  }),
  spot({
    id: 'riviere-dame-face-troisieme-mise-tirages-manques',
    title: 'Paire de dames face à une troisième mise',
    difficulty: 3,
    concepts: ['bluff-catch', 'cote-du-pot'],
    hole: 'Qs9s',
    hero: 2,
    board: 'QhJh5c2s3d',
    line: 'f f f r2.5 f c / x b3.5 c / x b8 c / x b19',
    villain: {
      seat: 0,
      range:
        'AA, KK, AQs, AQo, KQs, KQo, QJs, 55, JJ, Ah9h, Ah8h, Ah7h, Ah6h, Ah4h, Kh9h, Th9h, 9h8h, 8h7h, KTs, T9s, KTo:0.5',
      why: 'Dames fortes et mieux, face aux tirages à cœur et tirages de quinte qui n’ont rien touché.',
    },
    objective: 'Comparer les mains de valeur et les tirages manqués.',
    options: [
      [
        'c',
        'best',
        'Aucun tirage n’est rentré. Votre paire de dames ne bat que des bluffs, mais ils sont assez nombreux ici pour couvrir un prix de 29 %.',
      ],
      [
        'f',
        'mistake',
        'Se coucher par peur des dames mieux accompagnées oublie tous les cœurs et les roi-dix manqués. Contre la range supposée, vous gagnez plus souvent que le prix ne l’exige.',
      ],
      [
        'r60',
        'mistake',
        'Une relance fait coucher tous les bluffs et se fait payer par les mains qui vous battent. Votre main sert à payer, pas à relancer.',
      ],
    ],
    explanation:
      'Le bouton mise 19 bb dans 28,5 bb. Vous payez 19 bb pour un pot final de 66,5 bb : il faut 29 %. Contre la range supposée, vous gagnez environ 35 % du temps. Contre un adversaire qui ne bluffe presque jamais trois fois, ce chiffre chuterait et se coucher deviendrait correct.',
    lessons: ['attraper-un-bluff', 'compter-les-combos'],
  }),
  spot({
    id: 'riviere-roi-dix-face-trois-mises-utg',
    title: 'Roi-dix face à trois mises d’UTG',
    difficulty: 3,
    concepts: ['bluff-catch', 'cote-du-pot'],
    hole: 'KcTc',
    hero: 2,
    board: 'Kd9c4h3s7c',
    line: 'r2.5 f f f f c / x b2.75 c / x b7.5 c / x b18',
    villain: {
      seat: 3,
      range: 'AA, AKs, AKo, KQs, KQo, KK, 99, 44, QJs:0.5, A5s:0.5',
      why: 'UTG ouvre serré et le tableau offre peu de tirages : trois mises représentent surtout un roi supérieur ou mieux.',
    },
    objective: 'Chercher quels bluffs restent possibles avant de payer.',
    options: [
      [
        'f',
        'best',
        'Ce tableau n’a jamais offert beaucoup de tirages. Très peu de mains ont une raison de bluffer trois fois, et les rois d’UTG sont souvent mieux accompagnés.',
      ],
      [
        'c',
        'mistake',
        'Votre paire est belle, mais elle ne bat presque aucune main de valeur ici. Pour payer, il faudrait environ trois bluffs sur dix : la range supposée en contient à peine un.',
      ],
    ],
    explanation:
      'UTG mise 18 bb dans 26 bb. Vous payez 18 bb pour un pot final de 62 bb, soit 29 % d’équité nécessaire. Contre la range supposée, vous en avez environ 12 %. Face à un joueur connu pour ses bluffs, ajoutez des combinaisons et refaites le calcul : la réponse peut changer.',
    lessons: ['attraper-un-bluff', 'compter-les-combos'],
  }),
  spot({
    id: 'riviere-paire-de-valets-surmise',
    title: 'Une mise plus grosse que le pot',
    difficulty: 5,
    concepts: ['bluff-catch', 'cote-du-pot', 'taille-de-mise'],
    hole: 'Jc7c',
    hero: 2,
    board: 'Js8s4d2hKd',
    line: 'f f f r2.5 f c / x b3.5 c / x b9 c / x b45',
    villain: {
      seat: 0,
      range:
        'KK, 88, 44, AA, AKs, AKo, KJs, KJo, AsQs, AsTs, As9s, As7s, As6s, As5s, As4s, As3s, As2s, QsTs, Qs9s, Ts9s, 9s7s, 7s6s, 6s5s, T9o:0.5',
      why: 'Range tranchée : très bonnes mains d’un côté, piques et tirages de quinte manqués de l’autre.',
    },
    objective: 'Décider quand le prix et l’équité sont presque égaux.',
    options: [
      [
        'c',
        'best',
        'Le prix de 37 % est à peine couvert contre la range supposée. Vous n’avez aucun pique : tous les tirages manqués restent possibles en face. Payer est défendable, sans gain garanti.',
      ],
      [
        'f',
        'best',
        'Se coucher est tout aussi correct : la marge est trop faible pour s’y fier. Retirez quelques bluffs à la range adverse, et payer perd de l’argent.',
      ],
      [
        'r85',
        'mistake',
        'Mettre à tapis fait coucher les bluffs que vous battez déjà. Les rois et les brelans, eux, paieront. Vous payez plus cher pour gagner les mêmes pots.',
      ],
    ],
    explanation:
      'Le bouton mise 45 bb dans 30,5 bb. Vous payez 45 bb pour un pot final de 120,5 bb : il faut 37 %. Contre la range supposée, vous gagnez environ 39 % du temps. L’écart tient à quelques combinaisons de bluff. Payer ou se coucher se valent ; votre lecture de l’adversaire fait la différence.',
    lessons: ['attraper-un-bluff', 'taille-des-mises'],
  }),
  spot({
    id: 'riviere-deux-paires-relance-adverse',
    title: 'Deux paires, et la grosse blinde relance',
    difficulty: 4,
    concepts: ['cote-du-pot', 'texture', 'bluff-catch'],
    hole: 'AdKh',
    hero: 0,
    board: 'AcKc7d4s2c',
    line: 'f f f r2.5 f c / x b3.5 c / x b8 c / x b16 r52',
    villain: {
      seat: 2,
      range:
        'QcJc, QcTc, JcTc, Tc9c, 9c8c, 8c7c, Qc9c, 7c6c, 6c5c, Jc9c, Qc8c, Tc8c, 77, 44, 53s, A7s:0.5, K7s:0.5, QTo:0.1',
      why: 'Couleurs surtout, brelans, quinte avec 5-3, quelques doubles paires plus faibles et de rares bluffs.',
    },
    assumptions: ['À la rivière, cet adversaire relance rarement en bluff.'],
    objective: 'Juger votre main contre la range qui relance, pas contre celle qui payait.',
    options: [
      [
        'f',
        'best',
        'Vos deux paires étaient en tête au turn. Après un troisième trèfle et une forte relance, elles ne battent plus que quelques doubles paires inférieures et de rares bluffs.',
      ],
      [
        'c',
        'mistake',
        'Payer 36 bb parce que la main est belle ignore l’action. Il faudrait gagner plus d’une fois sur quatre, et la range qui relance ici vous bat bien plus souvent.',
      ],
      [
        'r86',
        'mistake',
        'Aucune main meilleure ne se couchera pour si peu de plus, et presque aucune main moins bonne ne paiera. Vous ajoutez de l’argent dans la pire situation.',
      ],
    ],
    explanation:
      'Après la relance, le pot fait 96,5 bb et il faut ajouter 36 bb : 27 % d’équité pour un total de 132,5 bb. Contre la range supposée, vous en avez environ 11 %. Votre mise de 16 bb restait bonne : des as et des rois pouvaient payer. C’est la relance qui change la situation.',
    lessons: ['attraper-un-bluff', 'turn-et-riviere'],
  }),
  spot({
    id: 'riviere-paire-de-dix-sous-roi-et-dame',
    title: 'Une paire de 10 sous deux cartes hautes',
    difficulty: 1,
    concepts: ['valeur', 'taille-de-mise'],
    hole: 'TdTc',
    hero: 0,
    board: 'Kh7s2c5dQs',
    line: 'f f f r2.5 f c / x b1.8 c / x x / x',
    villain: {
      seat: 2,
      range: 'K2s-K9s, KTo, KJo, K9o, Q7s, QTo, QJo, Q9o, 88, 99, A7s',
      why: 'Mains qui paieraient une mise proche du pot : rois, dames et quelques paires plus petites.',
    },
    assumptions: ['La range indiquée est celle qui paie une mise de 7 bb.'],
    objective: 'Demander qui paie avant de miser une main moyenne.',
    options: [
      [
        'x',
        'best',
        'Votre paire bat beaucoup de mains qui ont renoncé à miser. L’abattage est gratuit : vous gagnez ces pots sans donner aux rois et aux dames l’occasion de vous prendre une mise.',
      ],
      [
        'b3',
        'ok',
        'Un tiers du pot peut être payé par un 7 ou une paire de 8. L’opération est à peu près neutre, avec le risque de subir une relance.',
      ],
      [
        'b7',
        'mistake',
        'Les paires plus faibles se couchent presque toutes, les rois et les dames paient. Vous misez sans faire coucher mieux ni faire payer assez de moins bien.',
      ],
    ],
    explanation:
      'Le pot fait 9,1 bb. En position à la rivière, une mise de valeur doit gagner plus d’une fois sur deux quand elle est payée. Contre la range supposée qui paie 7 bb, votre paire de 10 gagne environ 18 % du temps. La parole vous mène directement à l’abattage.',
    lessons: ['miser-pour-la-valeur', 'turn-et-riviere'],
  }),
  spot({
    id: 'riviere-paire-de-sept-tableau-double',
    title: 'Paire de 7 et deux paires au tableau',
    difficulty: 4,
    concepts: ['cote-du-pot', 'bluff-catch', 'texture'],
    hole: '7s7d',
    hero: 2,
    board: '9c9dKhAsKd',
    line: 'f f f r2.5 f c / x b1.8 c / x x / x b6',
    villain: {
      seat: 0,
      range:
        'K2s-K9s, KTs, KJs, KQs, KTo, KJo, KQo, A9s:0.5, T9s:0.5, 98s:0.5, J9s:0.5, QJs, JTs, QTs, QJo, 87s, 76s, T8s',
      why: 'Fulls avec un roi ou un 9 d’un côté, mains sans rien de l’autre.',
    },
    objective: 'Lire vos cinq meilleures cartes, puis revoir le calcul de la cote.',
    options: [
      [
        'f',
        'best',
        'Votre paire de 7 ne joue plus : vos cinq cartes sont rois, neufs et as, toutes au tableau. Au mieux vous partagez, au pire vous affrontez un full.',
      ],
      [
        'c',
        'mistake',
        'Le prix semble bon, mais vous ne pouvez pas gagner le pot entier. Un partage ne rend que la moitié : il faudrait presque six bluffs sur dix pour rentrer dans vos frais.',
      ],
      [
        'r22',
        'mistake',
        'Relancer ne fait coucher que des mains qui partagent avec vous. Les rois et les neufs, qui ont un full, paient ou relancent encore, et vous perdez alors davantage.',
      ],
    ],
    explanation:
      'Vous payez 6 bb pour un pot final de 21,1 bb : il faut 28 % d’équité. Un partage compte pour moitié, donc l’adversaire devrait n’avoir ni roi, ni neuf, ni paire d’as environ 57 % du temps. Contre la range supposée, votre équité est d’environ 22 %, uniquement grâce aux partages.',
    lessons: ['classement-des-mains', 'cote-du-pot'],
  }),
  spot({
    id: 'riviere-roi-valet-tapis-court',
    title: 'Roi-valet et 12,5 bb derrière',
    difficulty: 2,
    concepts: ['tapis-court', 'spr', 'valeur'],
    hole: 'KcJd',
    hero: 0,
    stacks: [20, 20, 20, 20, 20, 20],
    board: 'Kd8s4h2c7d',
    line: 'f f f r2 f c / x b1.5 c / x b4 c / x',
    villain: {
      seat: 2,
      range: 'K2s-KTs, K9o, KTo, A8s, 87s, 98s, T8s, A8o, J8s, Q8s, 74s',
      why: 'Mains qui ont payé deux fois et peuvent payer encore : rois plus faibles, 8 et quelques doubles paires.',
    },
    assumptions: [
      'Tapis de 20 bb au départ. La grosse blinde aurait mis à tapis préflop avec as-roi.',
    ],
    objective: 'Adapter la dernière mise à un tapis plus petit que le pot.',
    options: [
      [
        'b12.5',
        'best',
        'Le tapis restant est inférieur au pot : une mise de taille normale. Les rois plus faibles paient souvent, certains 8 aussi, et vous dominez largement ces mains.',
      ],
      [
        'b5',
        'ok',
        'Un tiers du pot attire davantage de 8 et reste rentable. Vous laissez toutefois une partie du tapis adverse quand il a un roi, ce qui arrive souvent.',
      ],
      [
        'x',
        'mistake',
        'Vous terminez le coup sans tirer profit d’une main nettement devant. Les rares doubles paires ne suffisent pas à justifier cette prudence avec si peu de tapis en jeu.',
      ],
    ],
    explanation:
      'Le pot fait 15,5 bb et il reste 12,5 bb : un rapport de 0,8. Contre la range supposée qui peut payer, votre paire de rois gagne environ 82 % du temps. À cette profondeur, une bonne paire maximale est assez forte pour mettre le reste au milieu.',
    lessons: ['jouer-un-tapis-court', 'rapport-tapis-pot'],
  }),
];
