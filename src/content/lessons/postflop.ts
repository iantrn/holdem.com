import type { Course } from '../types.ts';

export const POSTFLOP: Course = {
  id: 'postflop',
  title: 'Après le flop',
  level: 'Intermédiaire',
  summary: 'Lire un tableau, choisir une mise et savoir pourquoi on la fait.',
  lessons: [
    {
      id: 'textures-de-flop',
      title: 'Les textures de flop',
      summary: 'Classer un flop en quelques secondes et prévoir s’il va beaucoup changer.',
      minutes: 7,
      requires: ['lire-une-range', 'outs-et-tirages'],
      concepts: ['texture', 'tirages'],
      blocks: [
        {
          type: 'text',
          text: 'La texture décrit ce que les trois cartes du flop rendent possible. Deux questions suffisent. Y a-t-il des tirages ? Quel joueur a le plus souvent touché ?',
        },
        {
          type: 'list',
          items: [
            '**Sèche** : trois couleurs différentes et des rangs éloignés, comme K♦ 8♠ 3♣. Peu de tirages.',
            '**Intermédiaire** : un ou deux ingrédients, par exemple deux cartes de même couleur, deux rangs voisins, ou les deux avec une troisième carte isolée.',
            '**Dynamique** : des rangs proches, souvent avec deux cartes de même couleur, comme J♥ T♥ 8♣. Beaucoup de turns changent le coup.',
          ],
        },
        {
          type: 'text',
          text: 'Deux cas à part. Un flop avec une paire, comme 8♣ 8♦ 3♥, est souvent sec : peu de mains l’ont touché. Un flop d’une seule couleur, comme K♥ 7♥ 2♥, dépend surtout d’un quatrième cœur. Sans cœur en main, votre top paire y est moins confortable.',
        },
        { type: 'title', text: 'La même top paire, deux histoires' },
        {
          type: 'cards',
          hole: 'AcKh',
          rival: '8h7h',
          board: 'Ks7d2c',
          caption:
            'Flop sec : contre cette deuxième paire, votre top paire a environ 82 % d’équité.',
        },
        {
          type: 'cards',
          hole: 'AcJd',
          rival: 'Ah9h',
          board: 'JhTh8c',
          caption:
            'Flop dynamique : contre ce double tirage, votre top paire n’a plus que 45 % environ. Elle est devant au flop, mais perd plus d’une fois sur deux.',
        },
        {
          type: 'check',
          question: {
            prompt: 'Comment classer ce flop ?',
            board: 'QhJs4h',
            choices: ['Sec', 'Intermédiaire', 'Dynamique'],
            answer: 1,
            why: 'Il a deux cœurs et deux rangs voisins, dame et valet, mais le 4 reste isolé. Il se place entre les deux extrêmes.',
          },
        },
        { type: 'title', text: 'Qui a touché ?' },
        {
          type: 'text',
          text: 'La texture se lit avec les ranges. Prenons la grosse blinde qui paie une ouverture du bouton, selon nos chartes. Sur K♠ 7♦ 2♣, elle n’a ni paire ni tirage dans 64 % des cas. Sur 9♥ 8♥ 6♣, ce chiffre tombe à 16 %.',
        },
        {
          type: 'text',
          text: 'Les cartes hautes aident donc l’ouvreur, qui garde les meilleurs as et les meilleurs rois. Les cartes moyennes et liées aident davantage celui qui a payé. Ces constats dépendent des ranges supposées : contre un joueur qui paie avec d’autres mains, refaites le raisonnement.',
        },
        {
          type: 'key',
          text: 'Un flop sec fige les forces. Un flop dynamique les remet en jeu à chaque carte. Demandez-vous toujours quelle range l’a le plus touché.',
        },
      ],
      quiz: [
        {
          prompt: 'Lequel de ces flops est le plus sec ?',
          choices: ['J♥ T♥ 8♣', 'Q♥ J♠ 4♥', 'K♦ 8♠ 3♣'],
          answer: 2,
          why: 'Trois couleurs différentes et aucun rang proche : aucune quinte ni couleur ne se dessine vraiment.',
        },
        {
          prompt:
            'UTG ouvre, la grosse blinde paie. Sur quel flop UTG garde-t-il l’avantage le plus net ?',
          choices: ['A♥ K♣ 7♠', '7♥ 6♣ 5♦', '9♥ 8♥ 6♣'],
          answer: 0,
          why: 'UTG possède AA, KK et AK. La grosse blinde aurait en général sur-relancé ces mains avant le flop. Les flops moyens et liés touchent bien mieux sa range.',
        },
        {
          prompt: 'Vous avez une top paire sur un flop dynamique. Que faut-il en retenir ?',
          hole: 'AcJd',
          board: 'JhTh8c',
          choices: [
            'Elle est forte et le restera jusqu’à la rivière',
            'Elle peut être devant, mais beaucoup de turns la fragilisent',
            'Elle est déjà battue et il faut se coucher à la première mise',
          ],
          answer: 1,
          why: 'Elle bat encore beaucoup de mains au flop. Mais un cœur, une dame, un 9 ou un 7 peuvent compléter une main adverse.',
        },
      ],
      facts: [
        {
          claim: 'Top paire contre deuxième paire sur flop sec',
          hero: 'AcKh',
          villain: '8h7h',
          board: 'Ks7d2c',
          equity: 0.82,
        },
        {
          claim: 'Top paire contre double tirage sur flop dynamique',
          hero: 'AcJd',
          villain: 'Ah9h',
          board: 'JhTh8c',
          equity: 0.45,
        },
      ],
    },
    {
      id: 'mise-de-continuation',
      title: 'La mise de continuation',
      summary: 'Décider si vous continuez à miser au flop après avoir relancé avant.',
      minutes: 7,
      requires: ['positions', 'textures-de-flop'],
      concepts: ['mise-de-continuation', 'texture'],
      blocks: [
        {
          type: 'text',
          text: 'Vous avez relancé avant le flop, un joueur a payé. Miser à nouveau au flop s’appelle une **mise de continuation**. Elle marche souvent, car un flop rate la plupart des mains. Elle n’est pas automatique pour autant.',
        },
        { type: 'title', text: 'Le flop qui s’y prête' },
        {
          type: 'cards',
          hole: 'AhQd',
          board: 'Ks7d2c',
          caption:
            'Vous avez ouvert à 2,5 bb au bouton, la grosse blinde a payé. Le pot fait 5,5 bb et elle dit parole.',
        },
        {
          type: 'text',
          text: 'Miser 1,8 bb, soit un tiers du pot, demande 1,8 / 7,3 = 25 % d’abandons pour être rentable, même avec une main sans aucune chance. Or la grosse blinde n’a ici ni paire ni tirage 64 % du temps avec nos chartes. Elle ne se couchera pas avec toutes ces mains, mais la marge est large.',
        },
        {
          type: 'check',
          question: {
            prompt: 'Pourquoi une petite mise suffit-elle souvent sur un flop sec ?',
            choices: [
              'Elle garantit de gagner le pot tout de suite',
              'Les mains qui ont raté se couchent déjà, et vous risquez peu',
              'Elle empêche l’adversaire de relancer',
            ],
            answer: 1,
            why: 'Une main sans paire ni tirage a peu de raisons de payer, même un petit prix. Miser plus gros risquerait davantage pour faire coucher à peu près les mêmes mains.',
          },
        },
        { type: 'title', text: 'Le flop qui freine' },
        {
          type: 'cards',
          hole: 'AcKd',
          board: '9h8h6c',
          caption:
            'Même situation, autre flop. La grosse blinde n’a rien que 16 % du temps, et vous n’avez pas de paire.',
        },
        {
          type: 'text',
          text: 'Ici, dire parole et voir le turn gratuitement est une bonne option par défaut. Miser se défend aussi contre quelqu’un qui abandonne trop. Si vous misez, faites-le moins souvent et plus cher.',
        },
        {
          type: 'list',
          items: [
            '**Plusieurs adversaires** : si chacun se couche une fois sur deux, les deux se couchent seulement une fois sur quatre. Bluffez moins.',
            '**Main moyenne** : une deuxième paire préfère souvent la parole. Les mains moins fortes se coucheraient et les meilleures paieraient.',
            '**Hors de position** : dites parole plus souvent. L’autre joueur parlera après vous à chaque tour.',
          ],
        },
        {
          type: 'key',
          text: 'Misez souvent et petit quand le flop est sec et favorable à votre range. Ralentissez quand il est dynamique, favorable à l’autre, ou à plusieurs.',
        },
      ],
      quiz: [
        {
          prompt:
            'Le pot fait 6 bb, vous misez 2 bb sans aucune chance d’améliorer. Quelle part d’abandons faut-il pour ne rien perdre ?',
          choices: ['20 %', '25 %', '33 %'],
          answer: 1,
          why: 'Vous risquez 2 pour gagner 6 : 2 / (6 + 2) = 25 %.',
        },
        {
          prompt:
            'Vous avez ouvert au bouton, la grosse blinde a payé. Quel flop invite le plus à miser petit et souvent ?',
          choices: ['9♥ 8♥ 6♣', '7♥ 6♣ 5♦', 'K♦ 8♠ 3♣'],
          answer: 2,
          why: 'Flop sec, avec une carte haute qui aide l’ouvreur. Les deux autres touchent bien la range de la grosse blinde.',
        },
        {
          prompt:
            'Deux adversaires se couchent chacun une fois sur deux, de façon indépendante. Quelle est la chance qu’ils se couchent tous les deux ?',
          choices: ['25 %', '50 %', '75 %'],
          answer: 0,
          why: '0,5 × 0,5 = 0,25. C’est pourquoi un bluff perd vite de sa valeur contre plusieurs joueurs.',
        },
        {
          prompt:
            'Vous avez ouvert au bouton. La grosse blinde, qui se défend normalement, dit parole. Quelle approche tient le mieux ?',
          hole: 'AcKd',
          board: '9h8h6c',
          choices: [
            'Dire parole souvent, et miser de temps en temps',
            'Miser à chaque fois, puisque vous avez relancé avant le flop',
            'Miser très petit, pour ne pas dévoiler votre main',
          ],
          answer: 0,
          why: 'Ce flop touche fortement l’autre range et une petite mise fera coucher peu de mains. La carte gratuite a de la valeur, sans que miser soit interdit.',
        },
      ],
    },
    {
      id: 'rapport-tapis-pot',
      title: 'Le rapport tapis-pot',
      summary: 'Prévoir dès le flop si votre main peut jouer tout le tapis.',
      minutes: 7,
      requires: ['cote-du-pot', 'textures-de-flop'],
      concepts: ['spr', 'cote-du-pot'],
      blocks: [
        {
          type: 'text',
          text: 'Une top paire est-elle assez forte pour jouer tout votre tapis ? Impossible à dire sans connaître la taille du pot. Le **rapport tapis-pot**, ou SPR, donne ce repère.',
        },
        {
          type: 'text',
          text: 'Prenez le tapis effectif, c’est-à-dire le plus petit des deux, au début du flop. Divisez-le par le pot.',
        },
        {
          type: 'table',
          head: ['Coup, avec 100 bb au départ', 'Pot au flop', 'Tapis restant', 'SPR'],
          rows: [
            ['Bouton ouvre à 2,5, grosse blinde paie', '5,5 bb', '97,5 bb', '17,7'],
            ['Grosse blinde sur-relance à 10, bouton paie', '20,5 bb', '90 bb', '4,4'],
          ],
          caption: 'La petite blinde s’est couchée dans les deux cas : ses 0,5 bb restent au pot.',
        },
        {
          type: 'text',
          text: 'Supposons des mises de la taille du pot, toutes payées. Le tapis est au milieu en une mise si le SPR vaut 1, en deux s’il vaut 4, en trois s’il vaut 13. Plus il est haut, plus il faudra une main forte pour aller au bout.',
        },
        {
          type: 'check',
          question: {
            prompt:
              'Le pot fait 12 bb. Il vous reste 36 bb, à votre adversaire 60 bb. Quel est le SPR ?',
            choices: ['3', '5', '8'],
            answer: 0,
            why: 'Seul le plus petit tapis compte : 36 / 12 = 3. L’adversaire ne peut pas vous prendre plus que ce que vous avez.',
          },
        },
        { type: 'title', text: 'Même main, deux décisions' },
        {
          type: 'cards',
          hole: 'QsQc',
          board: 'Jh8h4c',
          caption: 'Une surpaire sur un flop à tirages. L’adversaire met tout son tapis au flop.',
        },
        {
          type: 'list',
          items: [
            '**SPR de 2** : il faut 40 % d’équité. Supposons qu’il joue ainsi brelans, surpaires, tous ses AJ et KJ, QJ assorti et quelques tirages. Vous avez environ 48 % : payez.',
            '**SPR de 10** : il faut 48 %. S’il ne fait cela qu’avec brelans, surpaires AA ou KK et de rares gros tirages, vous tombez à 15 % environ : couchez-vous.',
          ],
        },
        {
          type: 'text',
          text: 'Le SPR ne décide pas seul. Il change le prix, mais surtout la range avec laquelle un joueur raisonnable risque son tapis. Si votre adversaire joue autrement, la réponse change aussi.',
        },
        {
          type: 'key',
          text: 'SPR = tapis effectif ÷ pot au flop. Bas, une top paire ou une surpaire suffit souvent. Haut, gardez les gros pots pour les mains très fortes.',
        },
      ],
      quiz: [
        {
          prompt:
            'Tapis de 40 bb au départ. Le CO ouvre à 2,5 bb, seule la grosse blinde paie. Quel est le SPR au flop ?',
          choices: ['6,8', '7,3', '17,7'],
          answer: 0,
          why: 'Le pot fait 2,5 + 2,5 + 0,5 = 5,5 bb et il reste 37,5 bb : 37,5 / 5,5 = 6,8. Diviser 40 par 5,5 oublie ce qui est déjà au pot.',
        },
        {
          prompt:
            'Le SPR est de 1 et l’adversaire met à tapis au flop. Quelle équité vous faut-il pour payer ?',
          choices: ['25 %', '33 %', '50 %'],
          answer: 1,
          why: 'Il mise l’équivalent du pot. Vous payez 1 pour un pot final de 3, soit 33 %.',
        },
        {
          prompt: 'Pourquoi une top paire perd-elle de sa valeur relative quand le SPR est élevé ?',
          choices: [
            'Parce que ses chances de s’améliorer diminuent',
            'Parce que la cote du pot n’a plus d’effet',
            'Parce que les mains prêtes à mettre un gros tapis la battent plus souvent',
          ],
          answer: 2,
          why: 'Les cartes ne changent pas, mais la plupart des joueurs risquent un gros tapis avec une range plus forte que pour un petit.',
        },
      ],
      facts: [
        {
          claim: 'Surpaire contre une range de tapis large, SPR de 2',
          hero: 'QsQc',
          villain: 'JJ, 88, 44, KK+, AJs, KJs, QJs, AJo, KJo, AhKh, AhTh, Th9h, 9h7h',
          board: 'Jh8h4c',
          equity: 0.476,
        },
        {
          claim: 'Surpaire contre une range de tapis étroite, SPR de 10',
          hero: 'QsQc',
          villain: 'JJ, 88, 44, KK+, AhKh, AhTh, Th9h',
          board: 'Jh8h4c',
          equity: 0.149,
        },
      ],
    },
    {
      id: 'taille-des-mises',
      title: 'La taille des mises',
      summary: 'Choisir un montant qui sert un but, pas une habitude.',
      minutes: 8,
      requires: ['cote-du-pot', 'rapport-tapis-pot'],
      concepts: ['taille-de-mise', 'cote-du-pot'],
      blocks: [
        {
          type: 'text',
          text: 'Une mise fixe un prix pour deux personnes : l’adversaire qui veut payer, et vous si vous bluffez. Changer la taille change les deux.',
        },
        {
          type: 'table',
          head: ['Mise', 'Équité pour payer', 'Abandons requis par un bluff', 'Défense minimale'],
          rows: [
            ['Un tiers du pot', '20 %', '25 %', '75 %'],
            ['La moitié du pot', '25 %', '33 %', '67 %'],
            ['Deux tiers du pot', '29 %', '40 %', '60 %'],
            ['Le pot', '33 %', '50 %', '50 %'],
            ['Deux fois le pot', '40 %', '67 %', '33 %'],
          ],
          caption:
            'Défense minimale : part de sa range que l’adversaire doit garder pour qu’un bluff sans aucune équité ne soit pas rentable d’office.',
        },
        { type: 'title', text: 'Faire payer un tirage' },
        {
          type: 'cards',
          hole: 'KsQd',
          rival: '7h6h',
          board: 'Kc9h4h2s',
          caption: 'Au turn, le tirage couleur a 9 outs et environ 20 % d’équité.',
        },
        {
          type: 'text',
          text: 'Une mise d’un tiers du pot lui offre presque exactement son prix. Une mise des deux tiers lui demande 29 % : sans gain futur à la rivière, payer devient une erreur. Il peut toutefois se rattraper si vous payez cher quand la couleur arrive.',
        },
        {
          type: 'check',
          question: {
            prompt:
              'Le pot fait 10 bb au flop et il reste 35 bb. Quelle taille, répétée au flop, au turn et à la rivière, met tout le tapis au milieu si vous êtes payé ?',
            choices: ['Un tiers du pot', 'La moitié du pot', 'Le pot'],
            answer: 1,
            why: '5 bb dans 10, puis 10 dans 20, puis 20 dans 40 : au total 35 bb. Un pot grossit vite quand chaque mise en suit une fraction constante.',
          },
        },
        { type: 'title', text: 'Petit ou gros ?' },
        {
          type: 'list',
          items: [
            '**Petit** : flop sec, range globalement favorable, beaucoup de mains moyennes qui veulent miser sans grossir le pot.',
            '**Gros** : tableau à tirages, ou range faite de mains très fortes et de bluffs, sans mains moyennes.',
          ],
        },
        {
          type: 'text',
          text: 'Ce sont des repères. Entre la moitié et les deux tiers du pot, l’écart est souvent mince et les deux se défendent. Contre un joueur attentif, utilisez la même taille pour la valeur et pour les bluffs d’une même situation.',
        },
        {
          type: 'key',
          text: 'Avant de miser, dites quelles mains doivent payer et lesquelles doivent se coucher. La bonne taille est celle qui sert ce but.',
        },
      ],
      quiz: [
        {
          prompt:
            'Au turn, vous misez la moitié du pot. L’adversaire a un tirage à 20 % et ne gagnera rien de plus à la rivière. Que vaut son paiement ?',
          choices: ['Il est rentable', 'Il est neutre', 'Il perd en moyenne'],
          answer: 2,
          why: 'Payer la moitié du pot demande 25 %. Avec 20 %, il perd un peu à chaque fois.',
        },
        {
          prompt: 'Face à une mise de deux fois le pot, quelle est la part minimale de défense ?',
          choices: ['33 %', '50 %', '67 %'],
          answer: 0,
          why: 'Pot / (pot + mise) = 1 / (1 + 2) = 33 %. Le chiffre de 67 % est la part d’abandons dont le bluffeur a besoin.',
        },
        {
          prompt:
            'Pourquoi garder la même taille pour vos mains fortes et vos bluffs, contre un joueur attentif ?',
          choices: [
            'Pour que chaque bluff réussisse plus souvent',
            'Pour que la taille ne révèle pas votre main',
            'Pour payer moins cher quand vous perdez',
          ],
          answer: 1,
          why: 'Si vos grosses mises sont toujours des mains fortes, il lui suffit de se coucher. Contre un joueur qui ne le remarque pas, varier peut se défendre.',
        },
        {
          prompt: 'Quelle range appelle le plus naturellement une très grosse mise ?',
          choices: [
            'Des mains très fortes et des bluffs',
            'Surtout des paires moyennes',
            'Toutes vos mains, quel que soit le tableau',
          ],
          answer: 0,
          why: 'Une grosse mise n’est payée que par de bonnes mains. Une paire moyenne n’y gagne guère : les mains plus faibles partent, les meilleures restent.',
        },
      ],
      facts: [
        {
          claim: 'Tirage couleur au turn contre top paire',
          hero: '7h6h',
          villain: 'KsQd',
          board: 'Kc9h4h2s',
          equity: 0.2045,
        },
      ],
    },
    {
      id: 'miser-pour-la-valeur',
      title: 'Miser pour la valeur',
      summary: 'Reconnaître une mise payée assez souvent par des mains moins fortes.',
      minutes: 7,
      requires: ['compter-les-combos', 'taille-des-mises'],
      concepts: ['valeur'],
      blocks: [
        {
          type: 'text',
          text: 'Avoir probablement la meilleure main ne suffit pas pour miser. La question est : **quand on me paie, suis-je encore devant plus d’une fois sur deux ?** Les mains qui se couchent n’ajoutent rien à une mise de valeur à la rivière.',
        },
        { type: 'title', text: 'Compter ce qui paie' },
        {
          type: 'cards',
          hole: 'AhKd',
          board: 'Ks9h4c2d7s',
          caption: 'Rivière. L’adversaire a dit parole et vous parlez en dernier.',
        },
        {
          type: 'table',
          head: ['Mains qui paieraient', 'Combos', 'Résultat'],
          rows: [
            ['KQ, KJ et KT', '24', 'Vous gagnez'],
            ['99, 77, 44 et 22', '12', 'Vous perdez'],
          ],
          caption:
            'Hypothèse : il ne paie qu’avec ces mains et ne relance jamais. On laisse de côté AK, qui partage.',
        },
        {
          type: 'text',
          text: 'Vous gagnez 24 fois sur 36, soit 67 %. Une mise de 6 bb rapporte en moyenne 2 bb de plus qu’une parole chaque fois qu’elle est payée : 0,67 × 6 − 0,33 × 6. Ce compte dépend de l’hypothèse de départ. S’il jetait KT, il resterait 16 combos contre 12, soit 57 % : la mise resterait bonne, mais rapporterait moins.',
        },
        {
          type: 'check',
          question: {
            prompt:
              'À la rivière, vous parlez en dernier. Votre mise serait payée par 10 combos moins forts et 14 combos meilleurs. Que faire avec cette main ?',
            choices: ['Miser petit', 'Miser gros', 'Dire parole'],
            answer: 2,
            why: 'Payé, vous ne gagnez que 10 fois sur 24, soit 42 %. Miser perd par rapport à une parole, sauf si votre mise fait coucher de meilleures mains.',
          },
        },
        { type: 'title', text: 'Ce qui déplace le seuil' },
        {
          type: 'list',
          items: [
            '**La taille** : plus vous misez gros, plus les mains moyennes disparaissent de la range qui paie.',
            '**La relance** : si l’adversaire peut relancer et vous faire quitter le coup, il faut plus de 50 %.',
            '**La position** : si vous parlez en premier, une parole peut aussi pousser l’autre à bluffer. Miser et dire parole peuvent alors se défendre.',
            '**La rue** : au flop et au turn, faire payer les tirages est une raison de plus de miser.',
          ],
        },
        {
          type: 'key',
          text: 'Nommez au moins deux mains moins fortes qui paieraient. Si vous n’en trouvez pas, ce n’est pas une mise de valeur.',
        },
      ],
      quiz: [
        {
          prompt:
            'Même rivière, mais cet adversaire ne paie qu’avec KQ (8 combos) ou un brelan (12 combos). Vous parlez en dernier. Que faire ?',
          hole: 'AhKd',
          board: 'Ks9h4c2d7s',
          choices: ['Dire parole', 'Miser, car vous avez la top paire', 'Mettre à tapis'],
          answer: 0,
          why: 'Payé, vous gagnez 8 fois sur 20, soit 40 %. La même main devient une parole, uniquement parce que la range qui paie a changé.',
        },
        {
          prompt:
            'À la rivière, vous misez 5 bb. Payé, vous gagnez 60 % du temps, et personne ne relance. Quel est votre gain moyen par paiement, par rapport à une parole ?',
          choices: ['−1 bb', '+1 bb', '+3 bb'],
          answer: 1,
          why: '0,6 × 5 − 0,4 × 5 = 3 − 2 = +1 bb. Les 3 bb oublient ce que vous perdez les autres fois.',
        },
        {
          prompt:
            'Vous misez une paire moyenne à la rivière. Toutes les mains moins fortes se couchent, toutes les meilleures paient. Qu’a apporté la mise ?',
          choices: [
            'Elle a protégé votre main',
            'Elle a gagné un peu de valeur',
            'Elle a seulement coûté quand vous étiez battu',
          ],
          answer: 2,
          why: 'Les mains qui se couchent perdaient déjà à l’abattage, et il ne reste plus de carte à venir contre laquelle se protéger.',
        },
      ],
      facts: [
        {
          claim: 'Top paire, meilleur kicker, contre KQ, KJ, KT et les brelans',
          hero: 'AhKd',
          villain: 'KQ, KJ, KT, 99, 77, 44, 22',
          board: 'Ks9h4c2d7s',
          equity: 0.667,
        },
        {
          claim: 'Même main quand l’adversaire jette KT',
          hero: 'AhKd',
          villain: 'KQ, KJ, 99, 77, 44, 22',
          board: 'Ks9h4c2d7s',
          equity: 0.571,
        },
        {
          claim: 'Même main quand seuls KQ et les brelans paient',
          hero: 'AhKd',
          villain: 'KQ, 99, 77, 44, 22',
          board: 'Ks9h4c2d7s',
          equity: 0.4,
        },
      ],
    },
    {
      id: 'bluffer',
      title: 'Bluffer',
      summary: 'Calculer quand un bluff rapporte et choisir les bonnes mains pour le faire.',
      minutes: 8,
      requires: ['taille-des-mises', 'miser-pour-la-valeur'],
      concepts: ['bluff', 'tirages'],
      blocks: [
        {
          type: 'text',
          text: 'Bluffer, c’est miser pour faire coucher une meilleure main. Ce n’est ni du courage ni du théâtre : c’est un prix à comparer à une fréquence.',
        },
        {
          type: 'text',
          text: 'Sans aucune chance de gagner à l’abattage, une mise B dans un pot P doit réussir **B ÷ (P + B)** du temps. Pour 8 bb dans 12 bb : 8 / 20 = 40 %. Si l’adversaire se couche une fois sur deux, vous gagnez en moyenne 0,5 × 12 − 0,5 × 8 = 2 bb.',
        },
        { type: 'title', text: 'Le semi-bluff' },
        {
          type: 'cards',
          hole: '7h6h',
          board: 'Kc9h4h2s',
          caption:
            'Turn, pot de 10 bb, 10 bb devant chacun. Vous mettez à tapis avec 9 outs pour la couleur.',
        },
        {
          type: 'text',
          text: 'Contre une top paire, vous avez encore environ 20 % d’équité si vous êtes payé. Le tapis n’a plus besoin de réussir 50 % du temps, mais 28 % environ. Attention : face à un meilleur tirage couleur, ce calcul devient trop optimiste.',
        },
        {
          type: 'check',
          question: {
            prompt:
              'À la rivière, le pot fait 9 bb et vous bluffez à 9 bb. Vous pensez être payé six fois sur dix. Que vaut ce bluff ?',
            choices: ['Il perd en moyenne', 'Il est neutre', 'Il gagne en moyenne'],
            answer: 0,
            why: 'Il doit réussir 9 / 18 = 50 % du temps, et il ne réussit que 40 %. Il coûte 0,4 × 9 − 0,6 × 9 = −1,8 bb en moyenne.',
          },
        },
        { type: 'title', text: 'Choisir sa main' },
        {
          type: 'cards',
          hole: 'AsQd',
          board: 'KsTs6d4s2c',
          caption: 'Rivière : la couleur est possible et vous n’avez pas de paire.',
        },
        {
          type: 'list',
          items: [
            'Votre main gagne rarement à l’abattage : vous sacrifiez peu en bluffant.',
            'Votre as de pique retire à l’adversaire toutes les couleurs à l’as. C’est un **bloqueur**.',
            'Votre histoire doit tenir debout : auriez-vous joué une couleur de la même façon depuis le flop ?',
          ],
        },
        {
          type: 'text',
          text: 'Un bon bloqueur ne rend pas un bluff obligatoire. Contre un joueur qui paie presque tout, le meilleur bluff est souvent celui que vous ne faites pas.',
        },
        {
          type: 'key',
          text: 'Un bluff a besoin d’un prix, d’un adversaire capable de se coucher et d’une main qui ne gagnerait pas autrement.',
        },
      ],
      quiz: [
        {
          prompt:
            'Rivière. Le pot fait 10 bb, vous misez 10 bb sans aucune chance à l’abattage. L’adversaire se couche 60 % du temps. Quel est le résultat moyen ?',
          choices: ['−2 bb', '+2 bb', '+6 bb'],
          answer: 1,
          why: '0,6 × 10 − 0,4 × 10 = +2 bb. Les 6 bb oublient ce que coûte la mise quand elle est payée.',
        },
        {
          prompt: 'Quelle main fait le meilleur candidat au bluff sur cette rivière ?',
          board: 'KsTs6d4s2c',
          choices: ['K♥ Q♣', '7♠ 3♠', 'A♠ J♦'],
          answer: 2,
          why: 'A♠ J♦ n’a pas de paire et bloque les couleurs à l’as. K♥ Q♣ peut gagner à l’abattage, et 7♠ 3♠ est déjà une couleur : ce serait une mise de valeur.',
        },
        {
          prompt:
            'Pourquoi un tirage peut-il bluffer au turn avec moins d’abandons qu’une main sans avenir ?',
          choices: [
            'Il gagne encore une partie des coups où il est payé',
            'Il fait coucher l’adversaire plus souvent',
            'Il risque une mise plus petite',
          ],
          answer: 0,
          why: 'L’équité restante rembourse une partie de la mise. La fréquence d’abandons, elle, dépend de l’adversaire, qui ne voit pas vos cartes.',
        },
        {
          prompt:
            'Un adversaire paie presque toutes les rivières. Quel est le premier ajustement ?',
          choices: [
            'Bluffer plus gros pour lui faire peur',
            'Bluffer beaucoup moins et miser davantage vos bonnes mains',
            'Dire parole avec toutes vos mains',
          ],
          answer: 1,
          why: 'Vos bluffs échouent trop souvent, mais vos mains fortes sont payées plus largement. Une mise plus grosse demande encore plus d’abandons.',
        },
      ],
      facts: [
        {
          claim: 'Tirage couleur au turn payé par une top paire',
          hero: '7h6h',
          villain: 'KsQd',
          board: 'Kc9h4h2s',
          equity: 0.2045,
        },
      ],
    },
    {
      id: 'attraper-un-bluff',
      title: 'Attraper un bluff',
      summary: 'Décider à la rivière avec une main qui ne bat que les bluffs.',
      minutes: 8,
      requires: ['compter-les-combos', 'bluffer'],
      concepts: ['bluff-catch', 'cote-du-pot'],
      blocks: [
        {
          type: 'text',
          text: 'Vous avez une main correcte à la rivière et l’adversaire mise. Toutes ses mains de valeur vous battent, tous ses bluffs perdent. Votre paire exacte compte alors peu. Il faut estimer une seule chose : **la part de bluffs dans ses mises**.',
        },
        {
          type: 'cards',
          hole: 'KdQs',
          board: 'Qh8h5c3s2d',
          caption:
            'Pot de 10 bb, l’adversaire mise 5 bb. Il vous faut 25 % : 5 pour un pot final de 20.',
        },
        {
          type: 'table',
          head: ['Range supposée', 'Combos'],
          rows: [
            ['Valeur : AQ, 88, 55, 33', '17'],
            ['Bluffs : huit tirages à cœur ratés', '8'],
          ],
          caption: 'Tirages retenus : A♥J♥, A♥T♥, K♥J♥, K♥T♥, J♥T♥, J♥9♥, T♥9♥, 7♥6♥.',
        },
        {
          type: 'text',
          text: 'Vous battez 8 combos sur 25, soit 32 %. C’est plus que 25 % : payez. Mais si ce joueur ne bluffe que 3 de ces 8 tirages, il reste 3 combos sur 20, soit 15 %, et il faut se coucher. La décision tient à l’hypothèse, pas à votre paire. Pour trouver les bluffs, remontez le coup : quels tirages a-t-il pu suivre au flop et au turn, et lesquels ont raté ?',
        },
        {
          type: 'check',
          question: {
            prompt:
              'Pot de 10 bb, mise de 5 bb. Vous comptez 12 combos de valeur et 6 bluffs. Que faire ?',
            choices: [
              'Payer',
              'Se coucher, car il a plus de valeur que de bluffs',
              'Se coucher, car il faut 50 % de bluffs',
            ],
            answer: 0,
            why: '6 bluffs sur 18, soit 33 %, contre 25 % nécessaires. Il n’est pas utile d’avoir raison une fois sur deux.',
          },
        },
        { type: 'title', text: 'Les cartes que vous tenez' },
        {
          type: 'text',
          text: 'Remplacez K♦ par K♥. L’adversaire ne peut plus avoir K♥J♥ ni K♥T♥ : vous battez 6 combos sur 23, soit 26 %. Le paiement devient presque neutre. Pour attraper un bluff, mieux vaut ne pas tenir les cartes des tirages ratés.',
        },
        {
          type: 'text',
          text: 'Sans information, la défense minimale, P ÷ (P + B), sert de point de départ : 67 % de votre range face à une demi-mise du pot. Ce n’est pas une obligation. Contre quelqu’un qui bluffe rarement, défendez moins.',
        },
        {
          type: 'key',
          text: 'Comparez la part de bluffs estimée à la cote du pot. Si vous ne pouvez nommer aucun bluff crédible, couchez-vous.',
        },
      ],
      quiz: [
        {
          prompt:
            'Même main et même range (17 combos de valeur, 8 bluffs), mais l’adversaire mise le pot. Que penser du paiement ?',
          hole: 'KdQs',
          board: 'Qh8h5c3s2d',
          choices: [
            'Il est clairement rentable',
            'Il est très serré : payer ou se coucher se valent presque',
            'C’est une grosse erreur',
          ],
          answer: 1,
          why: 'Il faut 33 % et vous avez 32 %. L’écart est plus petit que l’incertitude sur vos propres hypothèses.',
        },
        {
          prompt:
            'Le tirage à cœur a raté. Entre deux paires de dames identiques, laquelle préférer pour payer ?',
          board: 'Qh8h5c3s2d',
          choices: ['K♥ Q♠', 'Elles se valent exactement', 'K♦ Q♠'],
          answer: 2,
          why: 'Sans cœur en main, vous laissez à l’adversaire tous ses tirages ratés, donc plus de bluffs que vous battez.',
        },
        {
          prompt:
            'Un joueur très prudent, que vous connaissez bien, mise gros à la rivière. Il ne bluffe presque jamais ici. Que faire avec une main qui ne bat que les bluffs ?',
          choices: [
            'Se coucher',
            'Payer, pour respecter la part minimale de défense',
            'Relancer, pour savoir où vous en êtes',
          ],
          answer: 0,
          why: 'La défense minimale protège contre un joueur qui bluffe assez. S’il ne bluffe pas, il n’y a rien à attraper.',
        },
      ],
      facts: [
        {
          claim: 'Paire de dames sans cœur contre valeur et huit tirages ratés',
          hero: 'KdQs',
          villain: 'AQ, 88, 55, 33, AhJh, AhTh, KhJh, KhTh, JhTh, Jh9h, Th9h, 7h6h',
          board: 'Qh8h5c3s2d',
          equity: 0.32,
        },
        {
          claim: 'Même main, trois tirages ratés seulement',
          hero: 'KdQs',
          villain: 'AQ, 88, 55, 33, JhTh, Th9h, 7h6h',
          board: 'Qh8h5c3s2d',
          equity: 0.15,
        },
        {
          claim: 'Paire de dames avec le roi de cœur : deux bluffs de moins',
          hero: 'KhQs',
          villain: 'AQ, 88, 55, 33, AhJh, AhTh, JhTh, Jh9h, Th9h, 7h6h',
          board: 'Qh8h5c3s2d',
          equity: 0.261,
        },
      ],
    },
    {
      id: 'turn-et-riviere',
      title: 'Turn et rivière',
      summary: 'Continuer, ralentir ou abandonner quand une nouvelle carte tombe.',
      minutes: 8,
      requires: ['mise-de-continuation', 'attraper-un-bluff'],
      concepts: ['valeur', 'bluff', 'texture'],
      blocks: [
        {
          type: 'text',
          text: 'Au turn, deux choses changent en même temps : le pot a grossi et il ne reste qu’une carte à venir. Une erreur y coûte donc plus cher qu’au flop. Exemple : 5,5 bb au flop, une mise d’un tiers payée, puis une mise des deux tiers payée au turn. Le pot atteint environ 21 bb à la rivière.',
        },
        {
          type: 'cards',
          hole: 'AhKd',
          rival: 'Th9h',
          board: '9s6d2c',
          caption:
            'Flop : vos deux cartes hautes ont environ 22 % d’équité contre cette paire de 9.',
        },
        {
          type: 'table',
          head: ['Turn', 'Votre équité contre T♥ 9♥'],
          rows: [
            ['3♠, une carte neutre', '14 %'],
            ['K♣, votre top paire', '89 %'],
          ],
          caption: 'Avec six outs et une seule carte à venir, une main ratée perd vite sa valeur.',
        },
        { type: 'title', text: 'Miser une deuxième fois' },
        {
          type: 'text',
          text: 'Vous aviez ouvert au bouton, misé au flop et la grosse blinde a payé. Avant de recommencer, demandez-vous qui la nouvelle carte aide.',
        },
        {
          type: 'list',
          items: [
            '**Elle aide votre range** : un as, un roi ou une dame. Continuez plus souvent, même sans avoir touché.',
            '**Elle aide la sienne** : un 7 ou un 8 sur ce flop crée des quintes et des doubles paires. Ralentissez.',
            '**Elle ne change rien** : misez vos bonnes mains et quelques tirages. Abandonnez une partie du reste.',
          ],
        },
        {
          type: 'check',
          question: {
            prompt:
              'Vous avez misé au flop avec cette main et la grosse blinde a payé. Le turn est le 3♠. Quel est votre plan le plus solide face à un joueur qui paie facilement ?',
            hole: 'AhKd',
            board: '9s6d2c3s',
            choices: [
              'Miser encore, puisque vous avez commencé',
              'Mettre à tapis pour finir le coup',
              'Dire parole la plupart du temps',
            ],
            answer: 2,
            why: 'La carte ne vous aide pas et ce joueur se couche peu. Contre quelqu’un qui abandonne souvent au turn, une deuxième mise se défendrait.',
          },
        },
        { type: 'title', text: 'La rivière, sans avenir' },
        {
          type: 'text',
          text: 'Plus aucune carte ne vient : protéger sa main ou semi-bluffer n’a plus de sens. Rangez votre main dans une des trois familles. **Forte** : misez pour la valeur. **Moyenne** : dites parole et visez l’abattage. **Sans valeur** : bluffez ou abandonnez, selon le prix et l’adversaire.',
        },
        {
          type: 'text',
          text: 'Prévoyez la rivière dès le turn. Si vous misez maintenant, sachez quelles cartes vous feront continuer.',
        },
        {
          type: 'key',
          text: 'Chaque rue est une nouvelle décision. Avoir misé avant n’est pas une raison de miser encore.',
        },
      ],
      quiz: [
        {
          prompt:
            'Le pot fait 5,5 bb au flop. Vous misez la moitié du pot au flop puis au turn, et vous êtes payé deux fois. Quel est le pot à la rivière ?',
          choices: ['11 bb', '16,5 bb', '22 bb'],
          answer: 2,
          why: 'Une demi-mise du pot payée double le pot : 5,5 devient 11, puis 22.',
        },
        {
          prompt:
            'Vous avez ouvert au bouton et misé sur ce flop, la grosse blinde a payé. Quel turn favorise le plus votre range ?',
          board: '9s6d2c',
          choices: ['K♣', '8♥', '7♥'],
          answer: 0,
          why: 'Vous avez davantage de rois forts, comme AK et KQ dépareillé, que la grosse blinde sur-relance souvent. Le 7 et le 8 complètent surtout ses mains moyennes et liées.',
        },
        {
          prompt: 'Votre tirage couleur a raté à la rivière. Quelles options ont encore un sens ?',
          choices: [
            'Miser petit pour protéger la main',
            'Bluffer si le prix et l’adversaire s’y prêtent, sinon abandonner',
            'Bluffer dans tous les cas, puisque la main ne peut pas gagner autrement',
          ],
          answer: 1,
          why: 'Une main sans valeur est une candidate au bluff, pas une obligation. Il faut encore que l’adversaire se couche assez souvent.',
        },
        {
          prompt:
            'À la rivière, vous avez une paire moyenne et vous parlez en dernier. L’adversaire dit parole. Quel est le choix par défaut ?',
          choices: [
            'Dire parole et montrer votre main',
            'Miser gros pour faire coucher les mains moins fortes',
            'Miser pour savoir où vous en êtes',
          ],
          answer: 0,
          why: 'Une paire moyenne gagne souvent à l’abattage, mais une mise serait surtout payée par mieux. Faire coucher des mains déjà battues ne rapporte rien.',
        },
      ],
      facts: [
        {
          claim: 'Deux cartes hautes contre une paire de 9 au flop',
          hero: 'AhKd',
          villain: 'Th9h',
          board: '9s6d2c',
          equity: 0.221,
        },
        {
          claim: 'Même duel après un turn neutre',
          hero: 'AhKd',
          villain: 'Th9h',
          board: '9s6d2c3s',
          equity: 0.136,
        },
        {
          claim: 'Même duel après un roi au turn',
          hero: 'AhKd',
          villain: 'Th9h',
          board: '9s6d2cKc',
          equity: 0.886,
        },
      ],
    },
  ],
};
