import type { Course } from '../types.ts';

export const BASES: Course = {
  id: 'bases',
  title: 'Les bases',
  level: 'Débutant',
  summary: 'Suivre une main du début à la fin, savoir qui gagne et ce que chacun peut faire.',
  lessons: [
    {
      id: 'deroulement-d-une-main',
      title: 'Le déroulement d’une main',
      summary: 'Suivre une main complète, des blindes à l’abattage.',
      minutes: 6,
      requires: [],
      concepts: ['position'],
      blocks: [
        {
          type: 'text',
          text: 'Chaque joueur reçoit deux cartes que lui seul voit : sa **main privée**. Cinq cartes communes arrivent ensuite au milieu de la table : le **tableau**. Il y a deux façons de gagner le pot : tous les autres se couchent, ou vous montrez la meilleure main à la fin.',
        },
        { type: 'title', text: 'Les blindes' },
        {
          type: 'text',
          text: 'Avant la distribution, deux joueurs misent d’office. La petite blinde pose 0,5 bb, la grosse blinde 1 bb. L’abréviation « bb » désigne la valeur de la grosse blinde : c’est l’unité de toutes les leçons. Ces mises obligatoires donnent un enjeu à chaque main. Le bouton, et les blindes avec lui, avancent d’une place après chaque main.',
        },
        {
          type: 'table',
          head: ['Tour', 'Cartes distribuées', 'Parle en premier'],
          rows: [
            ['Préflop', '2 cartes privées', 'Le joueur assis après la grosse blinde'],
            ['Flop', '3 cartes communes', 'Le premier joueur en jeu après le bouton'],
            ['Turn', '1 carte commune', 'Le premier joueur en jeu après le bouton'],
            ['Rivière', '1 carte commune', 'Le premier joueur en jeu après le bouton'],
          ],
          caption:
            'Ordre valable à partir de trois joueurs. Le tête-à-tête a une règle à part, vue dans la leçon sur les positions.',
        },
        {
          type: 'text',
          text: 'Un tour de mises se termine quand tous les joueurs en jeu ont parlé et ont engagé la même somme, ou sont à tapis. Après la rivière, s’il reste au moins deux joueurs, on compare les mains : c’est l’**abattage**.',
        },
        {
          type: 'check',
          question: {
            prompt:
              'Au flop, il reste le bouton, qui a relancé, et la grosse blinde, qui a payé. Qui parle en premier ?',
            choices: [
              'Le bouton, car il a le bouton',
              'La grosse blinde',
              'Le bouton, car il a relancé en dernier',
            ],
            answer: 1,
            why: 'À partir du flop, on part de la gauche du bouton. Celui-ci parle donc toujours en dernier, même s’il a relancé.',
          },
        },
        {
          type: 'cards',
          hole: 'AsKd',
          rival: '8h7h',
          board: 'Kh8d3c6s2h',
          caption:
            'Vous êtes au bouton avec A♠ K♦, la grosse blinde a 8♥ 7♥. À l’abattage, votre paire de rois bat sa paire de huit.',
        },
        {
          type: 'list',
          items: [
            '**Préflop** : vous relancez à 2,5 bb. Tous se couchent sauf la grosse blinde, qui ajoute 1,5 bb. Avec les 0,5 bb de la petite blinde, le pot fait 5,5 bb.',
            '**Flop K♥ 8♦ 3♣** : elle fait parole, vous misez 2 bb, elle suit. Pot : 9,5 bb.',
            '**Turn 6♠** : vous faites parole tous les deux. Le pot ne change pas.',
            '**Rivière 2♥** : elle fait parole, vous misez 5 bb, elle suit. Pot : 19,5 bb, pour vous.',
          ],
        },
        {
          type: 'key',
          text: 'Quatre tours de mises au plus : préflop, flop, turn, rivière. Le pot revient au dernier joueur en jeu, ou à la meilleure main de cinq cartes à l’abattage.',
        },
      ],
      quiz: [
        {
          prompt:
            'Le joueur assis juste avant le bouton relance à 2,5 bb. Le bouton et la grosse blinde suivent, la petite blinde se couche. Combien contient le pot au flop ?',
          choices: ['5,5 bb', '6 bb', '7,5 bb', '8 bb'],
          answer: 3,
          why: 'Trois joueurs ont engagé 2,5 bb, soit 7,5 bb. Les 0,5 bb de la petite blinde restent au pot : 8 bb.',
        },
        {
          prompt: 'Au turn, vous misez et votre seul adversaire se couche. Que se passe-t-il ?',
          choices: [
            'Vous gagnez le pot tout de suite, sans montrer vos cartes',
            'La rivière est distribuée, puis vous gagnez le pot',
            'Vous devez montrer une main meilleure que la sienne',
          ],
          answer: 0,
          why: 'Il ne reste qu’un joueur en jeu : la main s’arrête et le pot lui revient, quelles que soient ses cartes.',
        },
        {
          prompt:
            'Préflop, plusieurs joueurs ont simplement suivi 1 bb. Personne n’a relancé. Que peut faire la grosse blinde ?',
          choices: [
            'Rien, le flop arrive aussitôt',
            'Payer 1 bb de plus ou se coucher',
            'Faire parole ou relancer',
          ],
          answer: 2,
          why: 'Elle a déjà engagé 1 bb, donc rien à suivre. Mais elle n’a pas encore parlé : elle garde le droit de relancer.',
        },
      ],
      facts: [
        {
          claim: 'La paire de rois bat la paire de huit à l’abattage',
          hero: 'AsKd',
          villain: '8h7h',
          board: 'Kh8d3c6s2h',
          equity: 1,
        },
      ],
    },
    {
      id: 'classement-des-mains',
      title: 'Le classement des mains',
      summary: 'Reconnaître la meilleure main de cinq cartes et départager deux mains proches.',
      minutes: 6,
      requires: ['deroulement-d-une-main'],
      concepts: ['valeur'],
      blocks: [
        {
          type: 'text',
          text: 'À l’abattage, chaque joueur retient les **cinq meilleures cartes** parmi sept : ses deux cartes privées et les cinq du tableau. Il peut en utiliser deux des siennes, une seule, ou aucune. Les rangs s’écrivent A, K, Q, J, T pour as, roi, dame, valet et dix.',
        },
        {
          type: 'table',
          head: ['Main', 'Exemple', 'Ce qui départage'],
          rows: [
            ['Quinte flush', '9♠ 8♠ 7♠ 6♠ 5♠', 'La carte la plus haute de la suite'],
            ['Carré', '7♠ 7♥ 7♦ 7♣ K♠', 'Le rang du carré, puis la cinquième carte'],
            ['Full', 'Q♠ Q♥ Q♦ 4♣ 4♠', 'Le brelan, puis la paire'],
            ['Couleur', 'A♥ J♥ 8♥ 4♥ 2♥', 'La plus haute carte, puis la suivante'],
            ['Quinte', 'T♠ 9♦ 8♣ 7♥ 6♠', 'La carte la plus haute de la suite'],
            ['Brelan', '5♠ 5♥ 5♦ K♣ 9♠', 'Le brelan, puis les deux autres cartes'],
            [
              'Deux paires',
              'K♠ K♥ 8♦ 8♣ A♠',
              'La grande paire, la petite, puis la cinquième carte',
            ],
            ['Paire', 'A♠ A♦ T♣ 7♥ 3♠', 'La paire, puis les trois autres cartes'],
            ['Carte haute', 'A♠ Q♦ 9♣ 6♥ 2♠', 'Les cinq cartes, de la plus haute à la plus basse'],
          ],
          caption:
            'De la plus forte à la plus faible. La quinte flush à l’as s’appelle quinte flush royale.',
        },
        { type: 'title', text: 'Les cartes qui départagent' },
        {
          type: 'cards',
          hole: 'AsKd',
          rival: 'AhQc',
          board: 'Ad9c7h4s2d',
          caption:
            'Deux paires d’as. On compare ensuite les autres cartes : votre roi bat sa dame. Cette carte s’appelle le kicker.',
        },
        {
          type: 'check',
          question: {
            prompt: 'Vous avez J♣ J♦, votre adversaire 7♥ 6♥. Qui gagne sur ce tableau ?',
            hole: 'JcJd',
            board: 'AsAdKcKhQs',
            choices: ['Vous, avec trois paires', 'Vous, grâce au valet', 'Partage du pot'],
            answer: 2,
            why: 'La meilleure main de chacun est au tableau : A-A-K-K-Q. Vos valets n’entrent pas dans les cinq meilleures cartes.',
          },
        },
        { type: 'title', text: 'Les pièges fréquents' },
        {
          type: 'list',
          items: [
            'Pique, cœur, carreau et trèfle ont la même valeur. Ils ne départagent jamais deux mains.',
            'L’as peut commencer une quinte : A-2-3-4-5 est la plus petite. Mais Q-K-A-2-3 n’en est pas une.',
            'Trois paires n’existent pas : seules les deux meilleures comptent, avec la carte restante la plus haute.',
            'Même catégorie et mêmes rangs sur les cinq cartes : le pot est partagé.',
          ],
        },
        {
          type: 'key',
          text: 'Formez la meilleure main de cinq cartes pour chacun, comparez la catégorie, puis les rangs un par un. Une sixième carte ne compte jamais.',
        },
      ],
      quiz: [
        {
          prompt: 'Vous avez Q♥ 3♥, votre adversaire A♣ 5♦. Qui gagne ?',
          hole: 'Qh3h',
          board: 'Kh8h5h5c2s',
          choices: [
            'Vous, avec une couleur',
            'Votre adversaire, avec un brelan et un as',
            'Votre adversaire, avec un full',
          ],
          answer: 0,
          why: 'Vous avez cinq cœurs : K-Q-8-5-3. Votre adversaire a un brelan de cinq. La couleur bat le brelan.',
        },
        {
          prompt: 'Vous avez 9♠ 9♦, votre adversaire K♠ 4♣. Qui gagne ?',
          hole: '9s9d',
          board: '9hKcKd4s2h',
          choices: [
            'Vous, car votre paire de rois complète un brelan',
            'Partage, car vous avez tous les deux un full',
            'Votre adversaire, car son brelan est plus haut',
          ],
          answer: 2,
          why: 'Vous avez 9-9-9-K-K, votre adversaire K-K-K-4-4. Entre deux fulls, on compare d’abord le brelan : les rois gagnent.',
        },
        {
          prompt: 'Vous avez 8♠ 7♠, votre adversaire A♥ 8♣. Qui gagne ?',
          hole: '8s7s',
          board: '8h7dKcKd2s',
          choices: [
            'Vous, avec une paire de plus',
            'Votre adversaire, grâce à son as',
            'Partage, avec les mêmes deux paires',
          ],
          answer: 1,
          why: 'Les deux meilleures paires sont rois et huit des deux côtés. La cinquième carte décide : l’as bat votre sept.',
        },
        {
          prompt: 'Vous avez A♠ 2♠, votre adversaire 7♦ 6♣. Qui gagne ?',
          hole: 'As2s',
          board: '5c4d3hKsJd',
          choices: [
            'Votre adversaire, car sa quinte monte au sept',
            'Vous, car votre quinte contient un as',
            'Partage, avec une quinte chacun',
          ],
          answer: 0,
          why: 'Dans A-2-3-4-5, l’as compte comme un : la quinte s’arrête au cinq. Celle de votre adversaire, 3-4-5-6-7, est plus haute.',
        },
      ],
      facts: [
        {
          claim: 'Le kicker roi bat le kicker dame',
          hero: 'AsKd',
          villain: 'AhQc',
          board: 'Ad9c7h4s2d',
          equity: 1,
        },
        {
          claim: 'La meilleure main est au tableau : partage',
          hero: 'JcJd',
          villain: '7h6h',
          board: 'AsAdKcKhQs',
          equity: 0.5,
        },
        {
          claim: 'La couleur bat le brelan',
          hero: 'Qh3h',
          villain: 'Ac5d',
          board: 'Kh8h5h5c2s',
          equity: 1,
        },
        {
          claim: 'Le full aux rois bat le full aux neuf',
          hero: '9s9d',
          villain: 'Ks4c',
          board: '9hKcKd4s2h',
          equity: 0,
        },
        {
          claim: 'La cinquième carte départage deux fois deux paires',
          hero: '8s7s',
          villain: 'Ah8c',
          board: '8h7dKcKd2s',
          equity: 0,
        },
        {
          claim: 'La quinte au sept bat la quinte au cinq',
          hero: 'As2s',
          villain: '7d6c',
          board: '5c4d3hKsJd',
          equity: 0,
        },
      ],
    },
    {
      id: 'positions',
      title: 'Les positions',
      summary: 'Nommer sa place à la table et savoir qui parlera après soi.',
      minutes: 6,
      requires: ['deroulement-d-une-main'],
      concepts: ['position', 'ouverture'],
      blocks: [
        {
          type: 'text',
          text: 'Votre place par rapport au bouton fixe le moment où vous parlez. C’est une donnée aussi importante que vos cartes : une même main peut s’ouvrir depuis le bouton et se coucher depuis la première place à parler.',
        },
        {
          type: 'table',
          head: ['Position', 'Joueurs après vous préflop', 'Mains ouvertes'],
          rows: [
            ['UTG, premier à parler', '5', '16 %'],
            ['HJ, deux sièges avant le bouton', '4', '19 %'],
            ['CO, juste avant le bouton', '3', '28 %'],
            ['BTN, le bouton', '2', '44 %'],
            ['SB, petite blinde', '1', '40 %'],
            ['BB, grosse blinde', '0', 'Sans objet'],
          ],
          caption:
            'Table à 6. Dernière colonne : part des mains que nos chartes ouvrent quand personne n’a encore relancé, à 100 bb. Ce sont des heuristiques, pas des valeurs exactes.',
        },
        {
          type: 'text',
          text: 'Les sigles viennent de l’anglais : UTG pour « under the gun », HJ pour « hijack », CO pour « cutoff », BTN pour « button », SB et BB pour les deux blindes. Quand il manque des joueurs, on retire les premières places. À quatre, le premier à parler est donc le CO.',
        },
        { type: 'title', text: 'Parler en dernier' },
        {
          type: 'text',
          text: 'Vous êtes **en position** sur un adversaire quand vous parlez après lui à partir du flop. Vous voyez son choix avant de faire le vôtre, sur les trois tours. Le bouton a cet avantage sur tout le monde. Les blindes, elles, parlent en dernier préflop, mais en premier ensuite.',
        },
        {
          type: 'check',
          question: {
            prompt:
              'Le CO ouvre, vous suivez au bouton, la grosse blinde suit. Qui parle en dernier au flop ?',
            choices: ['La grosse blinde', 'Le CO', 'Vous'],
            answer: 2,
            why: 'Au flop, l’ordre est : grosse blinde, CO, bouton. Vous êtes en position sur les deux autres.',
          },
        },
        {
          type: 'cards',
          hole: 'AdTd',
          board: 'Ts7c2h',
          caption:
            'Au bouton, vous voyez la grosse blinde faire parole avant de choisir : miser votre paire de dix, ou prendre une carte gratuite. Dans l’autre sens, vous auriez dû décider sans rien savoir.',
        },
        {
          type: 'list',
          items: [
            '**Moins de joueurs derrière** : le risque que l’un d’eux ait une main forte diminue. C’est pourquoi la range s’élargit d’UTG au bouton.',
            '**Entre les blindes** : la grosse blinde est en position sur la petite blinde à partir du flop.',
            '**En tête-à-tête** : le bouton poste la petite blinde. Il parle en premier préflop, puis en dernier.',
          ],
        },
        {
          type: 'key',
          text: 'Avant de regarder vos cartes, demandez-vous combien de joueurs parlent encore après vous, et qui parlera en dernier au flop.',
        },
      ],
      quiz: [
        {
          prompt: 'Vous ouvrez en HJ et seul le CO suit. Êtes-vous en position au flop ?',
          choices: [
            'Oui, car vous avez relancé le premier',
            'Non, le CO parlera après vous',
            'Oui, car vous êtes assis après les blindes',
          ],
          answer: 1,
          why: 'Le CO est plus proche du bouton que HJ. Il parle après vous au flop, au turn et à la rivière.',
        },
        {
          prompt: 'Si les six joueurs voient le flop, qui parle en premier ?',
          choices: ['UTG', 'Le bouton', 'La petite blinde', 'La grosse blinde'],
          answer: 2,
          why: 'Après le flop, on part de la gauche du bouton : la petite blinde. UTG ne parle en premier que préflop.',
        },
        {
          prompt: 'Pourquoi le bouton peut-il ouvrir plus de mains qu’UTG ?',
          choices: [
            'Il n’a que deux joueurs derrière lui et parlera en dernier après le flop',
            'Il reçoit en moyenne de meilleures cartes',
            'Il a déjà engagé une partie de la mise',
          ],
          answer: 0,
          why: 'Les cartes sont distribuées au hasard à toutes les places. L’avantage vient de l’ordre de parole et du nombre d’adversaires restants.',
        },
        {
          prompt: 'En tête-à-tête, qui parle en premier avant le flop ?',
          choices: [
            'La grosse blinde',
            'Le joueur qui a le plus petit tapis',
            'Le bouton, qui a posté la petite blinde',
          ],
          answer: 2,
          why: 'À deux, le bouton est aussi la petite blinde. Il parle en premier préflop, puis en dernier sur toutes les rues suivantes.',
        },
      ],
    },
    {
      id: 'actions-et-relances',
      title: 'Actions et relances',
      summary: 'Connaître les cinq actions possibles et calculer une relance minimum.',
      minutes: 6,
      requires: ['deroulement-d-une-main'],
      concepts: ['taille-de-mise'],
      blocks: [
        {
          type: 'text',
          text: 'Quand vient votre tour, une seule question fixe vos choix : y a-t-il une mise à suivre ?',
        },
        {
          type: 'table',
          head: ['Action', 'Quand', 'Effet'],
          rows: [
            ['Parole', 'Aucune mise à suivre', 'Vous restez en jeu sans rien engager'],
            ['Miser', 'Aucune mise à suivre', 'Les autres doivent suivre, relancer ou se coucher'],
            ['Suivre (payer)', 'Face à une mise', 'Vous engagez la même somme'],
            ['Relancer', 'Face à une mise', 'Vous augmentez la somme à suivre'],
            ['Se coucher', 'Face à une mise', 'Vous abandonnez le pot'],
          ],
          caption:
            'Préflop, la grosse blinde compte comme une mise : ouvrir, c’est donc déjà relancer. Une relance face à une ouverture s’appelle une sur-relance. Exception : si personne n’a relancé, la grosse blinde n’a rien à suivre mais peut quand même relancer.',
        },
        { type: 'title', text: 'La relance minimum' },
        {
          type: 'text',
          text: 'Une mise vaut au moins 1 bb. Une relance doit ajouter **au moins autant** que la dernière mise ou relance. On l’annonce par son total : « relance à 10 ». Si quelqu’un mise 3 bb, vous relancez au minimum à 6. Si vous relancez à 10, vous avez ajouté 7 : la relance suivante va au moins à 17. En No-Limit, le maximum est votre tapis entier.',
        },
        {
          type: 'check',
          question: {
            prompt: 'Préflop, un joueur ouvre à 2,5 bb. Quelle est la sur-relance minimum ?',
            choices: ['3,5 bb', '4 bb', '5 bb'],
            answer: 1,
            why: 'Son ouverture ajoute 1,5 bb à la grosse blinde. Il faut ajouter au moins autant : 2,5 + 1,5 = 4 bb.',
          },
        },
        {
          type: 'cards',
          hole: '8s8h',
          board: 'Kd8c3h',
          caption:
            'Le pot fait 6 bb, l’adversaire mise 4 bb. Avec un brelan, vous relancez à 13 : vous ajoutez 9 à sa mise. S’il veut relancer encore, ce sera à 22 au moins.',
        },
        { type: 'title', text: 'Le cas du tapis' },
        {
          type: 'list',
          items: [
            'Un tapis trop court pour suivre n’oblige pas à se coucher. S’il vous reste 8 bb face à une mise de 20, vous payez 8. En tête-à-tête, les 12 de trop reviennent à l’adversaire.',
            'On peut faire tapis pour moins que la relance minimum.',
            'Un tel tapis ne redonne pas le droit de relancer à qui a déjà parlé. Vous misez 10, un joueur fait tapis à 14 : il n’ajoute que 4. Vous pouvez payer ou vous coucher.',
          ],
        },
        {
          type: 'text',
          text: 'À trois joueurs ou plus, un tapis court crée un **pot annexe**. Vous et un adversaire engagez 30 bb, un troisième joueur est à tapis pour 10. Le pot principal réunit 10 bb de chacun, soit 30 bb, et se joue à trois. Les 20 bb restants de chacun de vous deux forment un pot annexe de 40 bb, que le troisième joueur ne peut pas gagner.',
        },
        {
          type: 'key',
          text: 'Relance minimum = mise actuelle + dernière augmentation. Et si parole est possible, ne vous couchez jamais : rester en jeu ne coûte rien.',
        },
      ],
      quiz: [
        {
          prompt: 'Au flop, l’adversaire mise 5 bb. À combien pouvez-vous relancer au minimum ?',
          choices: ['6 bb', '7,5 bb', '10 bb', '15 bb'],
          answer: 2,
          why: 'La dernière augmentation vaut 5 bb. Il faut en ajouter au moins 5 : la relance va à 10 bb au total.',
        },
        {
          prompt: 'L’adversaire mise 5 bb, vous relancez à 15 bb. Quelle est sa relance minimum ?',
          choices: ['20 bb', '25 bb', '30 bb'],
          answer: 1,
          why: 'Vous avez ajouté 10 bb à sa mise. Il doit ajouter au moins 10 : 15 + 10 = 25 bb.',
        },
        {
          prompt: 'Il vous reste 12 bb. Votre seul adversaire mise 30 bb. Que pouvez-vous faire ?',
          choices: [
            'Payer vos 12 bb à tapis, ou vous coucher',
            'Seulement vous coucher',
            'Payer 12 bb, puis compléter à la main suivante',
          ],
          answer: 0,
          why: 'On ne perd jamais plus que son tapis. Vous disputez le pot à hauteur de 12 bb, le reste de sa mise lui est rendu.',
        },
        {
          prompt:
            'Vous misez 10 bb. Un joueur fait tapis à 16 bb, un troisième suit 16 bb. Quels sont vos choix ?',
          choices: [
            'Payer, vous coucher ou relancer',
            'Faire parole ou payer',
            'Payer ou vous coucher',
          ],
          answer: 2,
          why: 'Le tapis n’ajoute que 6 bb, moins que les 10 bb exigés pour une relance complète. Comme vous avez déjà parlé, il ne vous redonne pas le droit de relancer.',
        },
      ],
    },
  ],
};
