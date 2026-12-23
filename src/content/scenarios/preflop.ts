import { spot } from './build.ts';

const TAPIS_COURT =
  'Référence : un équilibre calculé pour un jeu simplifié, en tête-à-tête et sans ante, où la petite blinde met à tapis ou se couche, et où la grosse blinde suit ou se couche.';

/** Décisions avant le flop, conformes aux chartes du produit. */
export const PREFLOP_SPOTS = [
  spot({
    id: 'utg-roi-sept-depareille',
    title: 'Un roi en premier de parole',
    difficulty: 1,
    concepts: ['ouverture', 'position'],
    hole: 'Kc7d',
    hero: 3,
    line: '',
    objective: 'Décider si cette main mérite d’entrer dans le coup depuis la première place.',
    options: [
      [
        'f',
        'best',
        'Cinq joueurs parlent encore après vous. Un roi avec un sept dépareillé touche rarement une main solide, et quand le roi sort, un meilleur kicker vous bat souvent.',
      ],
      [
        'c',
        'mistake',
        'Payer 1 bb laisse la grosse blinde voir le flop gratuitement et invite les relances. Vous jouez alors une main faible, souvent hors de position, sans avoir pu gagner les blindes tout de suite.',
      ],
      [
        'r2.5',
        'mistake',
        'La taille est bonne, la main ne l’est pas. Depuis cette place, ceux qui vous suivent tiennent souvent AK, KQ ou une paire, donc des mains qui dominent la vôtre.',
      ],
    ],
    explanation:
      'Le pot ne contient que 1,5 bb de blindes. Pour le gagner tout de suite, il faudrait faire coucher cinq joueurs. La charte ouvre environ 16 % des mains depuis UTG, et parmi les rois dépareillés seulement KJo et mieux. K7o en est loin : se coucher ne coûte rien et évite des pots difficiles.',
    lessons: ['choisir-ses-mains', 'positions'],
  }),
  spot({
    id: 'hj-as-neuf-depareille',
    title: 'A9 dépareillé au milieu de la table',
    difficulty: 3,
    concepts: ['ouverture', 'position'],
    hole: 'Ac9d',
    hero: 4,
    line: 'f',
    objective: 'Situer une main proche de la limite de la range d’ouverture.',
    options: [
      [
        'f',
        'best',
        'La charte s’arrête à ATo depuis cette place. Quatre joueurs parlent encore, et un as avec un petit kicker perd de gros pots contre AT, AJ, AQ et AK.',
      ],
      [
        'r2.5',
        'ok',
        'Ouvrir ici reste défendable si les joueurs suivants se couchent beaucoup. C’est juste un cran sous la limite de la charte : l’écart avec un fold est faible.',
      ],
      [
        'c',
        'mistake',
        'Entrer sans relancer abandonne la chance de gagner les blindes immédiatement. Vous invitez plusieurs joueurs avec une main qui supporte mal les pots à plusieurs et les relances derrière vous.',
      ],
    ],
    explanation:
      'Une ouverture à 2,5 bb pour gagner 1,5 bb doit passer sans être suivie 62,5 % du temps pour être rentable à elle seule. Avec quatre joueurs derrière, A9o compte trop souvent sur le flop, où son kicker est fragile. La décision est serrée : la charte se couche ici, mais ouvre A8o une place plus loin, au CO.',
    lessons: ['choisir-ses-mains', 'lire-une-range'],
  }),
  spot({
    id: 'btn-as-cinq-depareille',
    title: 'Tout le monde s’est couché jusqu’au bouton',
    difficulty: 1,
    concepts: ['ouverture', 'position', 'taille-de-mise'],
    hole: 'As5d',
    hero: 0,
    line: 'f f f',
    objective: 'Utiliser la dernière place de parole après le flop.',
    options: [
      [
        'f',
        'mistake',
        'Vous renoncez à la meilleure place de la table. Il ne reste que deux joueurs, et vous parlerez après eux sur chaque rue : A5o est largement assez bon ici.',
      ],
      [
        'c',
        'mistake',
        'Payer 1 bb offre un flop bon marché à la grosse blinde et retire la possibilité de gagner tout de suite. Au bouton, cette main préfère prendre l’initiative.',
      ],
      [
        'r2.5',
        'best',
        'Vous mettez la pression sur deux mains quelconques pour un risque mesuré. Si une blinde vous suit, vous avez la position et un as pour continuer le coup.',
      ],
      [
        'r4',
        'ok',
        'L’idée est bonne et la main convient tout à fait. Mais risquer 4 bb pour en gagner 1,5 demande 73 % de folds, contre 62,5 % avec 2,5 bb.',
      ],
    ],
    explanation:
      'Le pot vaut 1,5 bb. Une relance à 2,5 bb est rentable à elle seule si les deux blindes se couchent 62,5 % du temps. Vous n’avez même pas besoin d’en obtenir autant, car vous gardez la position quand on vous suit. La charte du bouton ouvre près de 44 % des mains, dont tous les as.',
    lessons: ['positions', 'choisir-ses-mains'],
  }),
  spot({
    id: 'bb-valet-huit-assortis-contre-btn',
    title: 'Grosse blinde avec J8 assortis',
    difficulty: 2,
    concepts: ['defense-blindes', 'cote-du-pot'],
    hole: 'Js8s',
    hero: 2,
    line: 'f f f r2.5 f',
    villain: {
      seat: 0,
      range:
        '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 53s+, 43s, A2o+, K8o+, Q9o+, J9o+, T9o, 98o',
      why: 'Range d’ouverture du bouton selon la charte, soit près de 44 % des mains.',
    },
    objective: 'Tenir compte de la blinde déjà postée avant de choisir.',
    options: [
      [
        'f',
        'mistake',
        'Vous abandonnez une main jouable alors que le prix est très bas. Face à une ouverture aussi large, se coucher avec J8 assortis donne trop de blindes au bouton.',
      ],
      [
        'c',
        'best',
        'Vous payez 1,5 bb et vous clôturez la parole. La main touche des paires, des quintes et des couleurs, et le prix compense votre mauvaise position après le flop.',
      ],
      [
        'r10',
        'ok',
        'Une sur-relance en bluff se défend de temps en temps contre une range large. Des mains comme A5 assortis conviennent mieux, car leur as retire des mains fortes adverses.',
      ],
    ],
    explanation:
      'Il faut suivre 1,5 bb dans un pot de 4 bb. L’équité nécessaire est donc 1,5 / 5,5, soit 27,3 %. Contre la range d’ouverture supposée du bouton, J8 assortis a environ 43 % d’équité. Vous n’en réaliserez pas la totalité hors de position, mais la marge est confortable. Contre une ouverture plus serrée, ce chiffre baisserait.',
    lessons: ['defendre-sa-blinde', 'cote-du-pot'],
  }),
  spot({
    id: 'bb-dames-contre-btn',
    title: 'Une paire de dames en grosse blinde',
    difficulty: 2,
    concepts: ['sur-relance', 'valeur', 'taille-de-mise'],
    hole: 'QcQd',
    hero: 2,
    line: 'f f f r2.5 f',
    villain: {
      seat: 0,
      range:
        '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 53s+, 43s, A2o+, K8o+, Q9o+, J9o+, T9o, 98o',
      why: 'Range d’ouverture du bouton selon la charte, soit près de 44 % des mains.',
    },
    objective: 'Construire un pot avec une main forte, à une taille que l’adversaire peut suivre.',
    options: [
      [
        'f',
        'mistake',
        'Seules les paires d’as et de rois vous devancent avant le flop. Se coucher ici abandonne l’une de vos meilleures mains pour un prix de 1,5 bb.',
      ],
      [
        'c',
        'ok',
        'Payer cache la force de votre main et reste rentable. Mais le pot demeure petit, et un as ou un roi au flop vous gênera avant que vous ayez fait payer AJ ou TT.',
      ],
      [
        'r10',
        'best',
        'À quatre fois l’ouverture, des mains moins fortes comme JJ, TT ou AQ peuvent encore suivre. Vous grossissez le pot en étant devant et vous reprenez l’initiative.',
      ],
      [
        'r25',
        'mistake',
        'Dix fois l’ouverture fait coucher presque tout ce que vous battez. Ceux qui continuent tiennent surtout AA, KK ou AK : vous gagnez peu et vous risquez beaucoup.',
      ],
    ],
    explanation:
      'Le pot est de 4 bb et vous devez ajouter 1,5 bb pour suivre. Contre la range supposée du bouton, QQ a environ 74 % d’équité : la main veut un gros pot. Une sur-relance à 10 bb laisse des mains dominées continuer. À 25 bb, l’adversaire ne garde presque que des mains qui vous battent ou vous tiennent tête.',
    lessons: ['sur-relancer', 'defendre-sa-blinde'],
  }),
  spot({
    id: 'bb-roi-huit-contre-utg',
    title: 'Un prix attirant face à UTG',
    difficulty: 3,
    concepts: ['defense-blindes', 'cote-du-pot', 'position'],
    hole: 'Kc8d',
    hero: 2,
    line: 'r2.5 f f f f',
    villain: {
      seat: 3,
      range: '55+, A2s+, K9s+, QTs+, JTs, T9s, 98s, ATo+, KJo+',
      why: 'Range d’ouverture d’UTG selon la charte, soit environ 16 % des mains.',
    },
    objective: 'Distinguer l’équité brute de celle que vous réaliserez vraiment.',
    options: [
      [
        'f',
        'best',
        'La cote paraît bonne, mais vous serez hors de position contre une range forte. Quand un roi sort, AK, KQ et KJ vous dominent : vous gagnez petit et perdez gros.',
      ],
      [
        'c',
        'mistake',
        'Vous comparez le prix à une équité que vous ne réaliserez pas. K8 dépareillé fait peu de quintes et de couleurs, et abandonnera souvent avant l’abattage.',
      ],
      [
        'r10',
        'mistake',
        'UTG a déjà une range serrée et continuera avec beaucoup de mains qui vous dominent. Pour un bluff, A5 assortis est un meilleur candidat : il bloque AA et fait des couleurs.',
      ],
    ],
    explanation:
      'Suivre 1,5 bb dans un pot de 4 bb demande 27,3 % d’équité. Contre la range supposée d’UTG, K8o a environ 34 % d’équité brute. La marge paraît positive, mais ce calcul suppose que vous voyez toujours les cinq cartes. Hors de position avec une main dominée, vous n’en réalisez qu’une partie. La charte se couche ici.',
    lessons: ['defendre-sa-blinde', 'equite'],
  }),
  spot({
    id: 'sb-as-cinq-assortis-contre-btn',
    title: 'Petite blinde avec A5 assortis',
    difficulty: 3,
    concepts: ['sur-relance', 'bluff'],
    hole: 'As5s',
    hero: 1,
    line: 'f f f r2.5',
    villain: {
      seat: 0,
      range:
        '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 53s+, 43s, A2o+, K8o+, Q9o+, J9o+, T9o, 98o',
      why: 'Range d’ouverture du bouton selon la charte, soit près de 44 % des mains.',
    },
    objective: 'Repérer ce qui fait un bon candidat à la relance sans main forte.',
    options: [
      [
        'f',
        'mistake',
        'Vous laissez passer une main bien trop bonne face à une ouverture large. Elle bloque des as forts, peut faire la couleur maximale et complète des quintes par le bas.',
      ],
      [
        'c',
        'ok',
        'Payer se défend, car la main joue bien après le flop. Mais vous serez hors de position, sans l’initiative, et la grosse blinde peut encore relancer derrière vous.',
      ],
      [
        'r10',
        'best',
        'Votre as retire des combinaisons de AA, AK et AQ, donc l’adversaire continue moins souvent. Et si l’on vous suit, il reste la couleur, la quinte et l’as.',
      ],
    ],
    explanation:
      'Vous ajoutez 9,5 bb pour gagner un pot de 4 bb. Sans aucune équité, il faudrait 70 % de folds. Si le bouton suit sa charte, il abandonne près de 79 % de ses ouvertures, sans compter la grosse blinde. Le bluff est donc rentable sous cette hypothèse. Contre un joueur qui suit trop, relancez surtout pour la valeur.',
    lessons: ['sur-relancer', 'bluffer'],
  }),
  spot({
    id: 'btn-roi-dame-face-sur-relance-bb',
    title: 'La grosse blinde répond à votre ouverture',
    difficulty: 3,
    concepts: ['sur-relance', 'position', 'cote-du-pot'],
    hole: 'KhQh',
    hero: 0,
    line: 'f f f r2.5 f r10',
    villain: {
      seat: 2,
      range: 'TT+, ATs+, A3s-A5s, KTs+, QTs+, JTs, AJo+, KQo',
      why: 'Range de sur-relance de la grosse blinde face au bouton selon la charte.',
    },
    objective: 'Choisir comment continuer quand vous garderez la position.',
    options: [
      [
        'f',
        'mistake',
        'KQ assortis fait partie des meilleures mains de votre range après AK et les grosses paires. L’abandonner en position laisserait la grosse blinde sur-relancer avec n’importe quoi.',
      ],
      [
        'c',
        'best',
        'Vous gardez dans le coup des mains que vous dominez, comme KJ ou QJ assortis. Vous parlez en dernier, et votre main peut faire paire, quinte ou couleur.',
      ],
      [
        'r22',
        'ok',
        'Relancer encore se défend à faible fréquence, car vous bloquez KK, QQ et AK. Mais une nouvelle relance à tapis vous ferait perdre une main qui joue bien.',
      ],
    ],
    explanation:
      'Il faut ajouter 7,5 bb dans un pot de 13 bb, soit 36,6 % d’équité nécessaire. Contre la range supposée, KQ assortis a environ 42 %. La marge n’est pas énorme, mais la position aide à la réaliser. Contre une sur-relance limitée à QQ+ et AK, le chiffre chuterait et se coucher deviendrait raisonnable.',
    lessons: ['sur-relancer', 'positions'],
  }),
  spot({
    id: 'co-roi-valet-face-sur-relance-btn',
    title: 'Sur-relance du bouton contre votre CO',
    difficulty: 3,
    concepts: ['sur-relance', 'position', 'cote-du-pot'],
    hole: 'KcJd',
    hero: 5,
    line: 'f f r2.5 r8 f f',
    villain: {
      seat: 0,
      range: 'TT+, AQs+, A4s-A5s, KJs+, AQo+',
      why: 'Range de sur-relance du bouton face au CO selon la charte.',
    },
    objective: 'Réévaluer une ouverture normale quand un joueur en position relance.',
    options: [
      [
        'f',
        'best',
        'Ouvrir était correct, continuer ne l’est plus. AK, KQ, AA, KK et JJ vous dominent, et vous jouerez toute la suite sans savoir ce que fera le bouton.',
      ],
      [
        'c',
        'mistake',
        'Le prix atteint à peine votre équité brute, et vous serez hors de position. Quand vous touchez un roi ou un valet, un meilleur kicker ou une paire supérieure vous coûte cher.',
      ],
      [
        'r21',
        'mistake',
        'Votre roi et votre valet bloquent quelques mains fortes, mais KJ dépareillé joue mal si l’on vous suit. Avec un bluff à placer ici, A5 assortis fait mieux.',
      ],
    ],
    explanation:
      'Suivre coûte 5,5 bb dans un pot de 12 bb, soit 31,4 % d’équité nécessaire. Contre la range supposée du bouton, KJo a environ 31 % d’équité brute. Hors de position et souvent dominé, vous en réaliserez moins. Avoir déjà mis 2,5 bb ne change rien : cet argent appartient au pot.',
    lessons: ['sur-relancer', 'choisir-ses-mains'],
  }),
  spot({
    id: 'btn-dames-face-4-bet-hj',
    title: 'Vos dames face à une quatrième relance',
    difficulty: 5,
    concepts: ['sur-relance', 'cote-du-pot', 'position'],
    hole: 'QcQd',
    hero: 0,
    line: 'f r2.5 f r8 f f r21',
    villain: {
      seat: 4,
      range: 'QQ+, AKs, A5s, AKo',
      why: 'Range de l’ouvreur qui relance encore selon la charte : très forte, avec A5 assortis en bluff.',
    },
    objective: 'Choisir une suite avec une très bonne main contre une range très forte.',
    options: [
      [
        'f',
        'mistake',
        'Se coucher est trop prudent avec cette cote. La range supposée contient encore AK et A5 assortis, que vous devancez. Contre un joueur qui ne relance ici que AA et KK, ce fold deviendrait bon.',
      ],
      [
        'c',
        'best',
        'Vous gardez la position et laissez dans le coup AK et les bluffs. Vous évitez aussi de mettre tout votre tapis avant le flop contre une range réduite à AA, KK et AK.',
      ],
      [
        'r100',
        'ok',
        'Le tapis se défend : il fait coucher A5 assortis et empêche AK de voir le flop à bon prix. En contrepartie, les mains qui suivent vous mettent souvent en mauvaise posture.',
      ],
    ],
    explanation:
      'Il faut ajouter 13 bb dans un pot de 30,5 bb, soit 29,9 % d’équité nécessaire. Contre la range supposée, QQ a environ 43 %. Payer est donc rentable, avec la position. La lecture compte beaucoup : la charte se contente de suivre avec QQ et met KK et AA à tapis, mais les deux lignes se défendent.',
    lessons: ['sur-relancer', 'compter-les-combos'],
  }),
  spot({
    id: 'tete-a-tete-10bb-t8-assortis',
    title: 'Dix blindes au bouton avec T8 assortis',
    difficulty: 4,
    concepts: ['tapis-court', 'bluff'],
    hole: 'Tc8c',
    hero: 0,
    stacks: [10, 10],
    line: '',
    villain: {
      seat: 1,
      range: '22+, A2s+, K2s+, Q7s+, Q6s:0.31, J8s+, T9s, A2o+, K5o+, Q9o+, JTo',
      why: 'Mains qui suivent un tapis de 10 bb dans l’équilibre de référence.',
    },
    assumptions: [TAPIS_COURT],
    objective: 'Additionner les folds adverses et votre équité quand on vous suit.',
    options: [
      [
        'f',
        'mistake',
        'Se coucher perd la petite blinde, soit 0,5 bb à chaque fois. La main paraît modeste, mais dans ce jeu simplifié le tapis perd nettement moins en moyenne.',
      ],
      [
        'r10',
        'best',
        'La grosse blinde se couche plus de six fois sur dix. Quand elle suit, T8 assortis garde environ 40 % d’équité, car deux cartes assorties et proches restent dangereuses contre la plupart des as et des rois.',
      ],
    ],
    explanation:
      'Dans l’équilibre de référence, la grosse blinde suit environ 38 % du temps. Votre tapis gagne alors 1 bb dans 62 % des cas. Sinon, vous avez près de 40 % d’un pot de 20 bb. La perte moyenne est d’environ 0,14 bb, contre 0,5 bb si vous vous couchez. L’écart dépend de la range qui suit.',
    lessons: ['jouer-un-tapis-court', 'equite'],
  }),
  spot({
    id: 'tete-a-tete-8bb-dame-neuf',
    title: 'Un tapis de huit blindes à payer',
    difficulty: 4,
    concepts: ['tapis-court', 'cote-du-pot', 'defense-blindes'],
    hole: 'Qc9d',
    hero: 1,
    stacks: [8, 8],
    line: 'r8',
    villain: {
      seat: 0,
      range:
        '22+, A2s+, K2s+, Q2s+, J2s+, T4s+, 95s+, 85s+, 74s+, 64s+, 53s+, A2o+, K2o+, Q5o+, Q4o:0.19, J7o+, T7o+, 97o+, 87o, 76o',
      why: 'Mains mises à tapis avec 8 bb par la petite blinde dans l’équilibre de référence.',
    },
    assumptions: [TAPIS_COURT],
    objective: 'Comparer la cote à votre équité contre une range de tapis très large.',
    options: [
      [
        'f',
        'mistake',
        'Q9 dépareillé ressemble à un fold, mais l’adversaire pousse ici bien plus d’une main sur deux. Vous coucher abandonne environ 0,7 bb en moyenne contre la range de référence.',
      ],
      [
        'c',
        'best',
        'Vous n’avez pas besoin d’être favori. Beaucoup de mains adverses sont plus faibles que la vôtre, comme Q5, J8 ou 87, et votre équité dépasse la cote demandée.',
      ],
    ],
    explanation:
      'Il faut suivre 7 bb dans un pot de 9 bb, soit 7 / 16 = 43,8 % d’équité nécessaire. Contre la range de référence, Q9o a environ 48 %. Aucune mise ne suivra : la comparaison directe suffit. Si l’adversaire met à tapis beaucoup moins de mains, votre équité baisse et se coucher peut devenir juste.',
    lessons: ['jouer-un-tapis-court', 'cote-du-pot'],
  }),
];
