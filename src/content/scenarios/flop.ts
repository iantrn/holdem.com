import { spot } from './build.ts';

const DEFENSE_BB_BTN =
  '22-99, A2s, A6s-A9s, K2s-K9s, Q4s-Q9s, J6s-J9s, T6s+, 95s+, 85s+, 74s+, 64s+, 53s+, 43s, A2o-ATo, K8o-KJo, Q9o+, J9o+, T8o+, 98o, 87o';

/** Décisions au flop. */
export const FLOP_SPOTS = [
  spot({
    id: 'flop-sec-as-dix-btn',
    title: 'As-dix sur un flop roi-sept-deux',
    difficulty: 2,
    concepts: ['mise-de-continuation', 'texture', 'bluff'],
    hole: 'AhTs',
    hero: 0,
    board: 'Kd7c2s',
    line: 'f f f r2.5 f c / x',
    villain: {
      seat: 2,
      range: DEFENSE_BB_BTN,
      why: 'Mains qui paient en grosse blinde face au bouton selon la charte, avant toute action au flop.',
    },
    assumptions: [
      'Sur ce tableau sans tirage, les mains sans paire de l’adversaire se couchent à peu près autant face à une petite mise que face à une grosse.',
    ],
    objective: 'Choisir une mise adaptée à un tableau qui touche peu de mains.',
    options: [
      [
        'x',
        'ok',
        'Prendre une carte gratuite se défend : votre as gagne parfois à l’abattage. Mais vous laissez des mains comme J9 ou 86 voir le turn sans rien payer.',
      ],
      [
        'b1.75',
        'best',
        'La petite mise suffit à faire coucher beaucoup de mains sans paire. Vous représentez un roi de façon crédible, et vous perdez peu si l’adversaire continue.',
      ],
      [
        'b5.5',
        'mistake',
        'Sous l’hypothèse énoncée, vous risquez trois fois plus pour obtenir presque les mêmes folds. Les rois et les bonnes paires suivent dans les deux cas.',
      ],
    ],
    explanation:
      'Le pot fait 5,5 bb. Miser 1,75 bb est rentable à lui seul si l’adversaire se couche 24 % du temps. À 5,5 bb, il en faudrait 50 %. Le tableau n’offre ni couleur ni quinte ouverte, et vous avez plus de rois forts que la grosse blinde. Une petite mise fréquente convient donc bien.',
    lessons: ['mise-de-continuation', 'textures-de-flop'],
  }),
  spot({
    id: 'flop-tirages-rois-btn',
    title: 'Deux rois sur un tableau à tirages',
    difficulty: 2,
    concepts: ['mise-de-continuation', 'texture', 'valeur'],
    hole: 'KsKd',
    hero: 0,
    board: 'Th8h5c',
    line: 'f f f r2.5 f c / x',
    villain: {
      seat: 2,
      range: DEFENSE_BB_BTN,
      why: 'Mains qui paient en grosse blinde face au bouton selon la charte, avant toute action au flop.',
    },
    objective: 'Adapter la taille à une main forte mais vulnérable.',
    options: [
      [
        'x',
        'mistake',
        'Vous donnez une carte gratuite aux cœurs et à des mains comme J9 ou 97. Vous renoncez aussi à faire payer un dix, qui suivra volontiers maintenant.',
      ],
      [
        'b1.75',
        'ok',
        'Vous prenez un peu de valeur et la main reste facile à jouer. Mais un tirage couleur reçoit un prix presque juste dès le turn, sans compter les gains futurs.',
      ],
      [
        'b4',
        'best',
        'Les dix, les paires moyennes et les tirages peuvent encore suivre, à un prix qui ne les arrange pas. Vous construisez le pot tant que votre paire est devant.',
      ],
    ],
    explanation:
      'Le pot fait 5,5 bb. Contre 1,75 bb, un tirage couleur doit gagner 19,4 % du temps, et il touche au turn environ 19 % du temps. Contre 4 bb, il lui faut 29,6 %. Votre main a environ 76 % d’équité contre la range de départ supposée. Elle veut un gros pot, mais craint beaucoup de cartes.',
    lessons: ['textures-de-flop', 'taille-des-mises'],
  }),
  spot({
    id: 'flop-connecte-as-dame-btn',
    title: 'As-dame quand le flop se connecte',
    difficulty: 4,
    concepts: ['mise-de-continuation', 'texture', 'position'],
    hole: 'AdQc',
    hero: 0,
    board: '8s7s6h',
    line: 'f f f r2.5 f c / x',
    villain: {
      seat: 2,
      range: DEFENSE_BB_BTN,
      why: 'Mains qui paient en grosse blinde face au bouton selon la charte, avant toute action au flop.',
    },
    objective: 'Repérer un tableau qui favorise le joueur qui a payé.',
    options: [
      [
        'x',
        'best',
        'Vous parlez en dernier et la carte suivante est gratuite. Un as ou une dame peut vous donner la meilleure main, sans risquer un check-raise sur un tableau difficile.',
      ],
      [
        'b1.75',
        'ok',
        'Une petite mise se défend si l’adversaire se couche assez avec ses hautes cartes. Elle rouvre toutefois la parole à des mains qui peuvent relancer et vous faire abandonner.',
      ],
      [
        'b4',
        'mistake',
        'Beaucoup de mains adverses ont ici une paire, une quinte ou un tirage et ne se couchent pas. Vous gonflez le pot sans paire et sans tirage.',
      ],
    ],
    explanation:
      'Contre la range supposée, vous n’avez qu’environ 39 % d’équité, malgré deux belles cartes. La grosse blinde possède des quintes avec T9, 95 ou 54, et des doubles paires. Une mise de 4 bb dans 5,5 bb demande 42 % de folds pour être rentable à elle seule : c’est beaucoup sur ce tableau. En position, la parole vous offre une carte gratuite.',
    lessons: ['textures-de-flop', 'mise-de-continuation'],
  }),
  spot({
    id: 'flop-as-haut-rois-co',
    title: 'Vos rois quand un as tombe',
    difficulty: 3,
    concepts: ['position', 'valeur', 'taille-de-mise'],
    hole: 'KsKc',
    hero: 5,
    board: 'Ad8c3s',
    line: 'f f r2.5 c f f /',
    villain: {
      seat: 0,
      range: '22-99, A8s-AJs, KTs, QTs+, JTs, T9s, 98s, 87s, 76s, AJo, KQo',
      why: 'Mains qui paient au bouton face au CO selon la charte.',
    },
    objective: 'Jouer une main moyenne hors de position sans gonfler le pot.',
    options: [
      [
        'x',
        'best',
        'Vos rois battent encore les paires et les hautes cartes sans as. Un petit pot leur convient, et la parole laisse le bouton miser avec des mains plus faibles.',
      ],
      [
        'b2',
        'ok',
        'Une petite mise se défend aussi : 99 ou 87 peuvent suivre une fois. Vous protégez votre paire à bas prix, mais les as ne se coucheront pas.',
      ],
      [
        'b6',
        'mistake',
        'Une mise proche du pot fait fuir les mains que vous battez et garde les as. Vous transformez une main d’abattage en gros pot hors de position.',
      ],
    ],
    explanation:
      'Le pot fait 6,5 bb. Vous avez environ 69 % d’équité contre la range supposée du bouton, mais cette moyenne cache deux groupes. Vous dominez les petites paires, qui paieront rarement deux grosses mises. Vous êtes loin derrière les as. Parole ou petite mise : les deux gardent le pot à la mesure de votre main.',
    lessons: ['miser-pour-la-valeur', 'taille-des-mises'],
  }),
  spot({
    id: 'flop-brelan-taille-btn',
    title: 'Combien miser avec un brelan ?',
    difficulty: 3,
    concepts: ['taille-de-mise', 'valeur', 'texture'],
    hole: '9h9d',
    hero: 0,
    board: 'KcTd9c',
    line: 'f f f r2.5 f c / x',
    villain: {
      seat: 2,
      range: DEFENSE_BB_BTN,
      why: 'Mains qui paient en grosse blinde face au bouton selon la charte, avant toute action au flop.',
    },
    objective: 'Relier la taille de la mise au nombre de mains prêtes à la payer.',
    options: [
      [
        'x',
        'mistake',
        'Cacher votre jeu coûte cher ici. Un trèfle, une dame ou un valet peut refroidir l’action ou vous dépasser, et vous perdez une rue de mise contre un roi ou un dix.',
      ],
      [
        'b1.5',
        'ok',
        'La mise reste correcte et garde beaucoup de mains faibles. Mais les rois, les dix et les tirages accepteraient de payer davantage : vous laissez de la valeur en route.',
      ],
      [
        'b4',
        'best',
        'Beaucoup de mains ont touché ce tableau et paieront une vraie mise : paires, tirages quinte et trèfles. Vous préparez aussi un gros pot sur les rues suivantes.',
      ],
      [
        'b5.5',
        'ok',
        'Miser le pot se défend, car le tableau est chargé de tirages. Vous perdrez simplement quelques paires faibles qui auraient suivi une mise un peu plus petite.',
      ],
    ],
    explanation:
      'Le pot fait 5,5 bb. Votre brelan a environ 88 % d’équité contre la range de départ supposée, même si QJ a déjà une quinte. Une mise de 4 bb oblige un tirage à gagner 29,6 % du temps pour suivre, contre 17,6 % seulement avec 1,5 bb. Les tailles de 4 à 5,5 bb sont proches ; donner une carte gratuite ne l’est pas.',
    lessons: ['taille-des-mises', 'miser-pour-la-valeur'],
  }),
  spot({
    id: 'flop-top-paire-kicker-neuf-bb',
    title: 'Top paire, kicker neuf',
    difficulty: 1,
    concepts: ['bluff-catch', 'cote-du-pot', 'texture'],
    hole: 'Kd9c',
    hero: 2,
    board: 'Ks8h3c',
    line: 'f f f r2.5 f c / x b3.5',
    villain: {
      seat: 0,
      range: 'AA, 88, 33, KTo+, KTs+, K9s, A8s, 87s, QJs, JTs, T9s, A5s, A4s, AQo:0.5',
      why: 'Rois, brelans, quelques paires de huit et des bluffs sans paire.',
    },
    objective: 'Défendre une bonne main sans la surestimer.',
    options: [
      [
        'f',
        'mistake',
        'Vous abandonnez la paire la plus haute du tableau face à une seule mise. Le bouton mise aussi des huit et des mains sans paire, que vous battez largement.',
      ],
      [
        'c',
        'best',
        'Vous gardez les bluffs et les paires plus faibles dans le coup. Le tableau offre peu de tirages, donc rien ne presse : vous pourrez réévaluer au turn.',
      ],
      [
        'r11',
        'mistake',
        'Contre cette range, une relance fait coucher ce que vous battez. Restent surtout les brelans, AA et les rois mieux accompagnés, contre qui un gros pot vous coûte cher.',
      ],
    ],
    explanation:
      'Il faut suivre 3,5 bb dans un pot de 9 bb, soit 28 % d’équité nécessaire. Contre la range supposée, K9 a environ 47 %. La marge couvre largement le fait d’être hors de position. Cette main se place entre les deux extrêmes : trop forte pour se coucher, trop moyenne pour gonfler le pot.',
    lessons: ['attraper-un-bluff', 'cote-du-pot'],
  }),
  spot({
    id: 'flop-petite-paire-petite-mise-bb',
    title: 'La plus petite paire face à un tiers de pot',
    difficulty: 2,
    concepts: ['bluff-catch', 'cote-du-pot', 'defense-blindes'],
    hole: 'Ac4d',
    hero: 2,
    board: 'Kh9s4c',
    line: 'f f f r2.5 f c / x b1.75',
    villain: {
      seat: 0,
      range:
        '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 53s+, 43s, A2o+, K8o+, Q9o+, J9o+, T9o, 98o',
      why: 'Le bouton mise ici petit avec toute sa range d’ouverture, qu’il ait touché ou non.',
    },
    objective: 'Relier la petite taille de la mise à la largeur de la range adverse.',
    options: [
      [
        'f',
        'mistake',
        'Se coucher avec une paire à ce prix laisse le bouton gagner avec n’importe quelle main. Il mise ici une range entière, dont une grande part n’a rien touché.',
      ],
      [
        'c',
        'best',
        'Votre paire bat toutes les mains qui ont manqué le tableau. Un as ou un quatre peut encore vous améliorer, et vous pourrez vous coucher si le turn apporte une grosse mise.',
      ],
      [
        'r7',
        'ok',
        'Relancer à l’occasion se défend contre une range aussi large, car votre as peut encore améliorer la main. C’est plus risqué que payer et cela demande un plan pour le turn.',
      ],
    ],
    explanation:
      'Vous devez suivre 1,75 bb dans un pot de 7,25 bb, soit 19,4 % d’équité nécessaire. Contre une range de mise aussi large, votre petite paire a environ 51 %. Elle ne vaut pas trois grosses mises, mais elle vaut celle-ci. Si le bouton ne misait que des rois et mieux, se coucher deviendrait raisonnable.',
    lessons: ['attraper-un-bluff', 'defendre-sa-blinde'],
  }),
  spot({
    id: 'flop-ventral-mise-pot-bb',
    title: 'Un six pour la quinte',
    difficulty: 2,
    concepts: ['tirages', 'cote-du-pot', 'cote-implicite'],
    hole: '8c7d',
    hero: 2,
    board: 'Ks5h4h',
    line: 'f f f r2.5 f c / x b5.5',
    villain: {
      seat: 0,
      range:
        '55, 44, AA, KTo+, K9s+, K5s, 54s, 76s, AhQh, AhJh, AhTh, Ah9h, Ah8h, Ah7h, Ah6h, Ah2h, QhJh, JhTh',
      why: 'Mise à hauteur du pot : rois, mains très fortes et gros tirages.',
    },
    objective: 'Évaluer un tirage à quatre cartes face à une grosse mise.',
    options: [
      [
        'f',
        'best',
        'Quatre six seulement complètent votre quinte, et l’un d’eux est un cœur dangereux. À ce prix, le tirage ne se finance ni maintenant ni par des gains futurs réalistes.',
      ],
      [
        'c',
        'mistake',
        'Vous payez le prix fort pour une carte qui arrive environ une fois sur douze au turn. Et si elle vient, l’adversaire ne vous donnera pas toujours tout son tapis.',
      ],
      [
        'r17',
        'mistake',
        'Un bluff demande des folds, or cette range de mise contient surtout des rois, des mains plus fortes et de gros tirages. Peu d’entre elles abandonneront après avoir misé le pot.',
      ],
    ],
    explanation:
      'Il faut suivre 5,5 bb dans un pot de 11 bb, soit 33,3 % d’équité nécessaire. Contre la range supposée, vous avez environ 19 %. Un six tombe au turn 4 fois sur 47, soit 8,5 %. Pour compenser par cette seule carte, il faudrait gagner en moyenne près de 48 bb de plus chaque fois. C’est trop demander.',
    lessons: ['outs-et-tirages', 'cote-implicite'],
  }),
  spot({
    id: 'flop-tirage-couleur-quinte-bb',
    title: 'Couleur et quinte en vue',
    difficulty: 3,
    concepts: ['tirages', 'cote-du-pot', 'bluff'],
    hole: 'JhTh',
    hero: 2,
    board: '9h8c3h',
    line: 'f f r2.5 f f c / x b4',
    villain: {
      seat: 5,
      range: 'TT+, 99, 88, 33, A9s, K9s, T9s, 98s, AhKh, AhQh, KhQh, AKo:0.3, QTs, 76s',
      why: 'Grosse mise du CO : grosses paires, brelans, neuf et tirages.',
    },
    objective: 'Mesurer la force d’un tirage qui a deux façons de rentrer.',
    options: [
      [
        'f',
        'mistake',
        'Vous abandonnez une main qui gagne environ une fois sur deux contre cette range. Aucune paire au flop ne signifie pas main faible : quinze cartes vous donnent une couleur ou une quinte.',
      ],
      [
        'c',
        'ok',
        'Payer est largement rentable et garde les bluffs adverses. Vous renoncez seulement à faire coucher tout de suite des mains comme AK, qui vous devancent encore.',
      ],
      [
        'r13',
        'best',
        'Vous pouvez gagner immédiatement et vous restez en bonne posture si l’on vous suit. Peu de mains supportent aussi bien un gros pot sans avoir encore de paire.',
      ],
    ],
    explanation:
      'Suivre 4 bb dans un pot de 9,5 bb demande 29,6 % d’équité. Neuf cœurs et six autres cartes, dames ou sept, font quinze outs. Contre la range supposée, vous avez environ 55 % d’équité. Payer gagne déjà. La relance y ajoute les folds adverses, au prix d’un pot plus gros hors de position : les deux se défendent.',
    lessons: ['outs-et-tirages', 'bluffer'],
  }),
  spot({
    id: 'flop-check-raise-as-dame-btn',
    title: 'Relancé après votre petite mise',
    difficulty: 4,
    concepts: ['bluff-catch', 'cote-du-pot', 'texture'],
    hole: 'AdQc',
    hero: 0,
    board: 'Ah8s3d',
    line: 'f f f r2.5 f c / x b1.75 r6.5',
    villain: {
      seat: 2,
      range: '88, 33, A8s, A8o, A3o, 54s, T9s, 97s:0.5, 76s:0.5',
      why: 'Brelans, doubles paires et quelques bluffs avec un peu d’équité.',
    },
    objective: 'Réagir à un check-raise avec une paire forte sur un tableau sec.',
    options: [
      [
        'f',
        'mistake',
        'Se coucher si haut dans votre range rendrait chaque relance adverse rentable. Le prix est bon, vous avez la position, et la range supposée contient encore des bluffs.',
      ],
      [
        'c',
        'best',
        'Vous laissez les bluffs continuer et vous limitez la perte contre les mains fortes. En position, vous pourrez abandonner si l’adversaire mise gros au turn puis à la rivière.',
      ],
      [
        'r18',
        'mistake',
        'Sur ce tableau sans tirage, les bluffs se couchent et les doubles paires continuent. Vous engagez un gros pot avec une seule paire, face à la partie forte de la range.',
      ],
    ],
    explanation:
      'Il faut ajouter 4,75 bb dans un pot de 13,75 bb, soit 25,7 % d’équité nécessaire. Contre la range supposée, AQ a environ 45 %. La paire est souvent battue, mais le prix suffit pour voir le turn. Contre un joueur qui ne relance jamais en bluff ici, se coucher deviendrait la bonne adaptation.',
    lessons: ['attraper-un-bluff', 'textures-de-flop'],
  }),
  spot({
    id: 'flop-sur-relance-tapis-40bb',
    title: 'Top paire et 31 bb derrière',
    difficulty: 4,
    concepts: ['spr', 'valeur', 'cote-du-pot'],
    hole: 'AcJc',
    hero: 0,
    stacks: [40, 40, 40, 40, 40, 40],
    board: 'Js8s3d',
    line: 'f f f r2.5 f r9 c / b8',
    villain: {
      seat: 2,
      range: 'QQ+, TT, AJs, AJo, KJs, QJs, AKs, AKo:0.5, AsQs, AsTs, As5s, As4s, KsQs, KsTs, QsTs',
      why: 'Grosses paires, valets, tirages à pique et quelques mains sans paire.',
    },
    assumptions: ['Tapis effectif de 40 bb au départ, donc 31 bb chacun au début du flop.'],
    objective: 'Utiliser le rapport entre le tapis et le pot pour fixer votre plan.',
    options: [
      [
        'f',
        'mistake',
        'Top paire avec le meilleur kicker est une main très forte quand il reste moins de deux fois le pot. Se coucher ici abandonne beaucoup d’équité à un bon prix.',
      ],
      [
        'c',
        'best',
        'Vous gardez les bluffs et les valets plus faibles dans le coup, avec la position. Vous êtes prêt à engager le reste sur la plupart des turns.',
      ],
      [
        'r31',
        'ok',
        'Le tapis se défend : il fait payer les piques et évite un turn gênant. En revanche, il fait coucher les bluffs, et les mains qui suivent vous devancent plus souvent.',
      ],
    ],
    explanation:
      'Au début du flop, le pot fait 18,5 bb pour 31 bb de tapis : un rapport d’environ 1,7. Suivre 8 bb dans 26,5 bb demande 23,2 % d’équité, et vous avez environ 52 % contre la range supposée. Avec un rapport aussi bas, votre top paire peut aller à tapis. Le choix porte sur le rythme, pas sur la main.',
    lessons: ['rapport-tapis-pot', 'miser-pour-la-valeur'],
  }),
  spot({
    id: 'flop-trois-joueurs-as-roi-co',
    title: 'As-roi à trois joueurs',
    difficulty: 5,
    concepts: ['mise-de-continuation', 'texture', 'bluff'],
    hole: 'AcKd',
    hero: 5,
    board: '9s8h5s',
    line: 'f f r2.5 c f c / x',
    assumptions: [
      'Le bouton et la grosse blinde ont payé avec des paires, des cartes assorties et des cartes qui se suivent.',
    ],
    objective: 'Mesurer combien de folds une mise doit obtenir face à deux adversaires.',
    options: [
      [
        'x',
        'best',
        'Deux ranges de paiement touchent souvent ce tableau, et le bouton parle encore après vous. Vous gardez vos six cartes pour une paire supérieure sans gonfler un pot difficile.',
      ],
      [
        'b2',
        'ok',
        'Une petite mise risque peu et peut passer si les deux adversaires jouent prudemment. Elle reste moins sûre ici, car une relance vous fait perdre vos chances d’améliorer.',
      ],
      [
        'b5.5',
        'mistake',
        'Il faut que les deux joueurs se couchent en même temps. Sur un tableau aussi connecté, l’un d’eux tient trop souvent une paire ou un tirage pour cela.',
      ],
    ],
    explanation:
      'Le pot fait 8 bb. Sans autre équité, une mise de 5,5 bb doit réussir 40,7 % du temps. Si les deux adversaires se couchent aussi souvent l’un que l’autre, chacun doit abandonner près de 64 % du temps. Ce tableau rend ce chiffre peu probable. À un seul adversaire, la même mise serait bien plus défendable.',
    lessons: ['mise-de-continuation', 'bluffer'],
  }),
];
