import { spot } from './build.ts';

/** Décisions au turn. */
export const TURN_SPOTS = [
  spot({
    id: 'turn-as-roi-deuxieme-mise',
    title: 'As-roi après un premier paiement',
    difficulty: 1,
    concepts: ['valeur', 'taille-de-mise'],
    hole: 'AdKs',
    hero: 0,
    board: 'Kc9h4d6h',
    line: 'f f f r2.5 f c / x b1.8 c / x',
    villain: {
      seat: 2,
      range:
        'KJo, KTo, K9o, K2s-K9s, A9s, Q9s, J9s, T9s, 98s, A9o, Q9o, J9o, T9o, 98o, 44, 66, 87s, 75s, Jh8h, Th8h',
      why: 'La grosse blinde a payé un tiers du pot : rois moyens, neufs, quelques tirages et rares mains très fortes.',
    },
    objective: 'Décider si votre main peut encore être payée par moins bien.',
    options: [
      [
        'b6.5',
        'best',
        'Rois moins bien accompagnés, neufs et tirages peuvent encore payer. Une mise proche de 70 % du pot fait grossir le coup et donne un mauvais prix aux tirages.',
      ],
      [
        'b3',
        'ok',
        'Miser petit garde presque toute la range adverse dans le coup et reste rentable. Vous gagnez simplement moins contre les rois, qui auraient souvent payé davantage.',
      ],
      [
        'x',
        'mistake',
        'Vous offrez une carte gratuite aux tirages et perdez une mise payée par beaucoup de mains battues. Avec la meilleure paire et le meilleur kicker, rien ne presse de ralentir.',
      ],
    ],
    explanation:
      'Le pot fait 9,1 bb. Contre la range supposée après son paiement au flop, votre équité est d’environ 77 %. Le 6 ouvre un tirage couleur et aide peu de mains. Il reste deux rues pour construire le pot : miser 6,5 bb maintenant prépare une mise utile à la rivière.',
    lessons: ['miser-pour-la-valeur', 'turn-et-riviere'],
  }),
  spot({
    id: 'turn-as-carte-favorable-tirage',
    title: 'Un as tombe et vous n’avez pas de paire',
    difficulty: 4,
    concepts: ['bluff', 'tirages', 'position'],
    hole: 'QsJs',
    hero: 5,
    board: 'Ts6d3cAs',
    line: 'f f r2.5 f f c / x b1.8 c / x',
    assumptions: ['La grosse blinde a payé au flop surtout avec un dix, un 6 ou une petite paire.'],
    objective: 'Reconnaître une carte qui aide votre range et votre main à la fois.',
    options: [
      [
        'b6.5',
        'best',
        'L’as appartient plus souvent à votre range d’ouverture. Les dix et les petites paires deviennent inconfortables, et douze cartes vous donnent une couleur ou une quinte si l’on vous paie.',
      ],
      [
        'x',
        'ok',
        'Prendre une carte gratuite se défend : votre tirage est puissant et vous évitez une relance. Vous renoncez toutefois à faire coucher de meilleures mains sur une très bonne carte.',
      ],
      [
        'b3',
        'ok',
        'Une petite mise garde l’initiative à faible risque. Elle met moins de pression sur les dix, qui paieront plus souvent un tiers du pot que les deux tiers.',
      ],
    ],
    explanation:
      'Le pot fait 9,1 bb. Une mise de 6,5 bb doit réussir environ 42 % du temps si votre main ne valait rien. Ici, vous avez aussi neuf piques et trois autres rois, soit douze cartes utiles : le bluff a besoin de moins de réussite. Les trois lignes se défendent, la mise forte exploite mieux l’as.',
    lessons: ['bluffer', 'turn-et-riviere'],
  }),
  spot({
    id: 'turn-roi-au-dessus-de-la-dame',
    title: 'Un roi passe au-dessus de votre paire de dames',
    difficulty: 2,
    concepts: ['valeur', 'taille-de-mise', 'position'],
    hole: 'Qs9s',
    hero: 0,
    board: 'Qh7d3cKc',
    line: 'f f f r2.5 f c / x b1.8 c / x',
    villain: {
      seat: 2,
      range: 'K2s-K9s, K9o, KTo, KJo, QTo, QJo, 77, 33, 7c6c, 8c7c, Ac7c, Jc9c, Tc9c, Q8s, A7s',
      why: 'Mains qui paieraient une grosse mise : rois, dames, brelans, quelques 7 et tirages à trèfle.',
    },
    assumptions: ['La range indiquée est celle qui continue face à une grosse mise.'],
    objective: 'Choisir la taille du pot qui convient à une main moyenne.',
    options: [
      [
        'x',
        'best',
        'Votre main gagne souvent un petit pot, rarement un gros. La parole garde les mains faibles dans le coup et vous laisse payer une mise raisonnable à la rivière.',
      ],
      [
        'b3',
        'ok',
        'Une petite mise peut encore être payée par un 7 ou un tirage, et fait payer la carte suivante. Elle ouvre aussi la porte à une relance désagréable.',
      ],
      [
        'b9',
        'mistake',
        'À hauteur du pot, les mains moins bonnes se couchent et les rois restent. Vous construisez un gros pot précisément contre les mains qui vous battent.',
      ],
    ],
    explanation:
      'Le pot fait 9,1 bb. Contre la range qui continue face à 9 bb, votre équité tombe vers 17 %. Contre l’ensemble des mains qui ont parlé, elle est bien meilleure. C’est le signe d’une main à montrer à peu de frais. Parole ou petite mise sont raisonnables, la grosse mise ne l’est pas.',
    lessons: ['turn-et-riviere', 'taille-des-mises'],
  }),
  spot({
    id: 'turn-brelan-troisieme-coeur-relance',
    title: 'Le troisième cœur tombe, puis une relance',
    difficulty: 5,
    concepts: ['texture', 'cote-du-pot', 'tirages'],
    hole: '8s8c',
    hero: 0,
    board: 'Jh8h4c2h',
    line: 'f f f r2.5 f c / x b3.5 c / x b8 r26',
    villain: {
      seat: 2,
      range:
        'QhTh, Th9h, Kh9h, Kh7h, Kh6h, Kh5h, Ah9h, Ah7h, Ah6h, 9h7h, 7h6h, 6h5h, Qh9h, Qh7h, 44, J8s, J4s, J8o:0.5, AhJc:0.5, AhJd:0.5, AhTc:0.5, KhTc:0.5, Ah9c:0.5',
      why: 'Environ six couleurs faites sur dix mains, le reste en doubles paires, brelans et bluffs avec un gros cœur.',
    },
    objective: 'Évaluer une main forte quand un tirage évident vient de rentrer.',
    options: [
      [
        'c',
        'best',
        'Vous battez les doubles paires et les bluffs, et dix cartes vous donnent un full ou un carré contre une couleur. Le prix de 28 % est couvert, et vous gardez la position.',
      ],
      [
        'f',
        'mistake',
        'La couleur est possible, pas certaine. Même face à elle, vous vous améliorez environ une fois sur quatre. Ajoutez les mains que vous battez : votre équité dépasse nettement le prix.',
      ],
      [
        'r94',
        'mistake',
        'Votre tapis fait coucher les bluffs et se fait payer par les couleurs. Vous risquez 86 bb de plus alors que payer 18 bb conserve toutes les mains que vous dominez.',
      ],
    ],
    explanation:
      'Après la relance, le pot fait 46,5 bb et il faut ajouter 18 bb : le prix est de 28 %. Contre la range supposée, votre brelan a environ 49 %. Face à une couleur seule, il descend vers 23 %. Si le tableau ne se double pas à la rivière, une grosse mise pourra vous faire coucher.',
    lessons: ['cote-du-pot', 'turn-et-riviere'],
  }),
  spot({
    id: 'turn-deuxieme-paire-apres-deux-paroles',
    title: 'Le bouton a renoncé à miser au flop',
    difficulty: 3,
    concepts: ['valeur', 'taille-de-mise'],
    hole: '8h7h',
    hero: 2,
    board: 'Ks8d3c5h',
    line: 'f f f r2.5 f c / x x',
    villain: {
      seat: 0,
      range:
        'AQo, AJo, ATo, A2s-A7s, A9s, QJs, QJo, JTs, JTo, QTs, QTo, T9s, T9o, 98s, 87s, 77, 66, 99, TT, K2s-K6s, Q9s, J9s, 76s, 64s',
      why: 'La parole du bouton au flop signale surtout des hauteurs, des paires moyennes et quelques rois faibles.',
    },
    objective: 'Utiliser l’information donnée par la parole adverse.',
    options: [
      [
        'b3',
        'best',
        'Votre paire de 8 est souvent devant. Une mise d’environ la moitié du pot fait payer les paires plus faibles et oblige des mains à deux cartes hautes à renoncer à leurs chances.',
      ],
      [
        'x',
        'ok',
        'Parole se défend : vous gardez le pot petit et laissez le bouton bluffer. Le risque est d’offrir une rivière gratuite à des mains comme dame-valet ou valet-dix.',
      ],
      [
        'b8',
        'mistake',
        'Miser bien plus que le pot fait coucher presque tout ce que vous battez. Il restera surtout des rois et des paires supérieures. Votre main n’a pas besoin de ce risque.',
      ],
    ],
    explanation:
      'Le pot fait 5,5 bb. Contre la range supposée après la parole au flop, vous avez environ 75 % d’équité. Beaucoup de ces mains gardent pourtant six cartes utiles, parfois plus. Une mise de 3 bb leur fait payer le prix. Vous parlez en premier : rien ne garantit que le bouton misera à votre place.',
    lessons: ['turn-et-riviere', 'miser-pour-la-valeur'],
  }),
  spot({
    id: 'turn-paire-de-dames-deuxieme-mise-adverse',
    title: 'Paire de dames face à une deuxième mise',
    difficulty: 2,
    concepts: ['bluff-catch', 'cote-du-pot'],
    hole: 'QdTh',
    hero: 2,
    board: 'Qc8h4s2c',
    line: 'f f f r2.5 f c / x b1.8 c / x b6.5',
    villain: {
      seat: 0,
      range:
        'AA, KK, AQs, AQo, KQs, KQo, QJs, QJo, 88, 44, Q8s, Q9s:0.5, JTs, T9s, J9s, AcKc, AcJc, Ac9c, Ac7c, Ac5c, Ac3c, KcJc, KcTc, Kc9c, 7c6c, 6c5c, 65s, 76s, KJo:0.3, KTo:0.3',
      why: 'Le bouton ouvre large : dames, grosses paires et brelans, mais aussi tirages à trèfle, tirages de quinte et quelques bluffs.',
    },
    objective: 'Défendre assez souvent face à un adversaire qui continue de miser.',
    options: [
      [
        'c',
        'best',
        'Vous avez la meilleure paire du tableau et le 2 change peu de choses. Les tirages adverses continuent de miser : payer les garde dans le coup, pour un prix acceptable.',
      ],
      [
        'f',
        'mistake',
        'Abandonner la paire de dames dès la deuxième mise laisse le bouton gagner avec tous ses tirages. Votre équité dépasse le prix demandé contre sa range supposée.',
      ],
      [
        'r20',
        'mistake',
        'Une relance fait coucher les bluffs et garde surtout les dames mieux accompagnées, les brelans et de gros tirages. Votre main préfère un pot de taille moyenne.',
      ],
    ],
    explanation:
      'Le bouton mise 6,5 bb dans 9,1 bb. Vous payez 6,5 bb pour un pot final de 22,1 bb : il faut 29 %. Contre la range supposée, vous avez environ 41 %. Payer ne vous engage pas à payer aussi la rivière : une grosse troisième mise sera une nouvelle décision.',
    lessons: ['attraper-un-bluff', 'cote-du-pot'],
  }),
  spot({
    id: 'turn-paire-de-six-face-utg',
    title: 'Une paire de 6 face à UTG qui insiste',
    difficulty: 2,
    concepts: ['bluff-catch', 'cote-du-pot', 'position'],
    hole: '6c6s',
    hero: 2,
    board: 'Ts8d2cKh',
    line: 'r2.5 f f f f c / x b1.8 c / x b7',
    villain: {
      seat: 3,
      range: 'AA, KK, QQ, JJ, TT, 88, AKs, AKo, KQs, KQo, KJs, KTs, ATs, QJs, AJs, AQs',
      why: 'UTG ouvre serré : après deux mises, surtout des rois et de grosses paires, avec quelques tirages de quinte.',
    },
    objective: 'Réévaluer une petite paire quand la carte et la mise changent la situation.',
    options: [
      [
        'f',
        'best',
        'Payer un tiers du pot au flop se défendait. Ici, le roi renforce la range d’UTG, le prix monte et deux cartes seulement améliorent nettement votre main.',
      ],
      [
        'c',
        'mistake',
        'Vous ne battez que des bluffs, peu nombreux dans une range d’UTG. Même si vous êtes devant, il faudra encore tenir une rivière en parlant en premier.',
      ],
      [
        'r22',
        'mistake',
        'Transformer votre paire en bluff vise une range qui se couche peu : rois, grosses paires et brelans. Vous risqueriez 22 bb pour en gagner 16, sans réelle chance de vous améliorer.',
      ],
    ],
    explanation:
      'UTG mise 7 bb dans 9,1 bb. Il faut payer 7 bb pour un pot final de 23,1 bb, soit 30 % d’équité. Contre la range supposée, vous en avez environ 16 %. Un adversaire qui bluffe beaucoup plus changerait le calcul, mais rien ne l’indique ici.',
    lessons: ['attraper-un-bluff', 'turn-et-riviere'],
  }),
  spot({
    id: 'turn-dames-faible-rapport-tapis-pot',
    title: 'Paire de dames dans un pot sur-relancé',
    difficulty: 3,
    concepts: ['spr', 'cote-du-pot', 'valeur'],
    hole: 'QhQd',
    hero: 2,
    stacks: [50, 50, 50, 50, 50, 50],
    board: 'Ts9s4d2h',
    line: 'f f f r2.5 f r9 c / b6 c / b15 r35',
    villain: {
      seat: 0,
      range: 'AA:0.25, KK:0.25, JJ, TT, 99, ATs, KTs, QTs, JTs, T9s, AsJs, As8s, KsJs, 8s7s, QsJs',
      why: 'Le bouton met son tapis avec brelans et doubles paires, mais aussi des dix, des valets et de gros tirages.',
    },
    assumptions: ['Tapis de 50 bb au départ : il vous reste 20 bb, et payer vous met à tapis.'],
    objective: 'Relier l’engagement du tapis au prix final.',
    options: [
      [
        'c',
        'best',
        'Il reste 20 bb pour un pot de plus de 80 bb. Vous battez les dix, les valets et vous devancez les tirages : le prix est couvert très largement.',
      ],
      [
        'f',
        'mistake',
        'Se coucher demanderait d’être battu plus de quatre fois sur cinq. La range adverse contient trop de paires inférieures et de tirages pour cela. Votre mise de 15 bb vous engageait déjà.',
      ],
    ],
    explanation:
      'Avant la carte du turn, le pot faisait 30,5 bb pour 35 bb de tapis : un rapport proche de 1. Après le tapis adverse, vous payez 20 bb pour un total de 100,5 bb. Il faut 20 % d’équité, et vous avez environ 58 % contre la range supposée. Seul un adversaire qui n’a ici que des mains énormes rendrait ce paiement mauvais.',
    lessons: ['rapport-tapis-pot', 'cote-du-pot'],
  }),
  spot({
    id: 'turn-as-roi-tableau-connecte',
    title: 'As-roi sur un tableau qui se connecte',
    difficulty: 3,
    concepts: ['bluff', 'texture'],
    hole: 'AdKc',
    hero: 0,
    board: '9h8h3c7h',
    line: 'f f f r2.5 f c / x b1.8 c / x',
    villain: {
      seat: 2,
      range:
        'A9s, K9s, Q9s, J9s, T9s, T9o, 98s, 98o, 87s, 87o, A8s, K8s, T8s, 77, 66, 55, JTo, 76s, 65s, 33, Ah6h, Kh6h, Kh5h, 6h5h, Qh6h, J8s, Q8s, 86s, A7s, 97s',
      why: 'Après son paiement au flop, la grosse blinde a surtout des paires, des doubles paires, des quintes et des cœurs.',
    },
    objective: 'Juger si la nouvelle carte soutient encore votre histoire.',
    options: [
      [
        'x',
        'best',
        'Le 7 de cœur complète couleurs et quintes, et renforce surtout la grosse blinde. Vous voyez la rivière gratuitement et gardez vos rares chances de toucher une bonne paire.',
      ],
      [
        'b6.5',
        'mistake',
        'Beaucoup de paires ont maintenant un tirage en plus et ne se coucheront pas. Sans cœur, sans paire et sans tirage, votre main ne sait pas quoi faire après un paiement.',
      ],
      [
        'b18',
        'mistake',
        'Miser le double du pot demande environ deux abandons sur trois. Cette carte donne trop de mains solides à la grosse blinde pour en espérer autant, et vous avez très peu de secours.',
      ],
    ],
    explanation:
      'Le pot fait 9,1 bb. Une mise de 6,5 bb doit faire coucher environ 42 % des mains, sur une carte qui améliore la range adverse. Votre équité est d’environ 6 % contre la range supposée : le secours est très mince. Avec l’as de cœur en main, miser deviendrait bien plus défendable.',
    lessons: ['bluffer', 'textures-de-flop'],
  }),
];
