import type { Course } from '../types.ts';

/** Équilibre tapis-ou-fold à 10 bb, recopié de src/strategy/data/pushfold.json. */
const PUSH_10 =
  '22+, A2s+, K2s+, Q2s+, J3s+, T4s+, 95s+, 84s+, 74s+, 64s+, 53s+, 43s:0.76, A2o+, K2o+, Q7o+, J8o+, T8o+, 97o+, 87o, 76o';
const CALL_10 = '22+, A2s+, K2s+, Q7s+, Q6s:0.31, J8s+, T9s, A2o+, K5o+, Q9o+, JTo';

export const APPROFONDIR: Course = {
  id: 'approfondir',
  title: 'Aller plus loin',
  level: 'Avancé',
  summary: 'Tapis courts, adversaires différents, théorie des tournois et état d’esprit.',
  lessons: [
    {
      id: 'jouer-un-tapis-court',
      title: 'Jouer un tapis court',
      summary: 'Savoir quand mettre à tapis ou suivre un tapis avec 20 bb ou moins.',
      minutes: 8,
      requires: ['choisir-ses-mains', 'cote-du-pot'],
      concepts: ['tapis-court', 'cote-du-pot'],
      blocks: [
        {
          type: 'text',
          text: 'Avec 10 bb, une relance normale engage déjà un quart de votre tapis. Le jeu se simplifie : souvent, vous mettez tout ou vous vous couchez. Cette situation a une vraie solution calculée, à condition de fixer les règles.',
        },
        {
          type: 'text',
          text: 'Voici ces règles : **deux joueurs**, blindes de 0,5 et 1 bb, sans ante. La petite blinde, qui est aussi au bouton, met à tapis ou se couche. La grosse blinde suit ou se couche.',
        },
        {
          type: 'table',
          head: ['Tapis', 'Met à tapis', 'Suit', 'Équité pour suivre'],
          rows: [
            ['5 bb', '72 % des mains', '62 %', '40 %'],
            ['10 bb', '58 %', '37 %', '45 %'],
            ['15 bb', '45 %', '28 %', '46,7 %'],
            ['20 bb', '40 %', '22 %', '47,5 %'],
          ],
          caption:
            'Équilibre calculé par un solveur pour ce jeu précis, avec des équités estimées par tirages. Plus le tapis est court, plus on joue large.',
        },
        { type: 'title', text: 'Pousser plus large que suivre' },
        {
          type: 'text',
          text: 'Celui qui met à tapis a deux façons de gagner : l’adversaire se couche, ou il suit et perd à l’abattage. Celui qui suit n’a que la seconde. À 10 bb, Q♥ 8♣ met à tapis mais ne suit pas.',
        },
        {
          type: 'range',
          range: PUSH_10,
          caption: 'Petite blinde, 10 bb : mains qui mettent à tapis, soit 58 %.',
        },
        {
          type: 'check',
          question: {
            prompt:
              'Tête-à-tête, 10 bb chacun. La petite blinde met à tapis, vous êtes en grosse blinde. Quelle équité vous faut-il pour suivre ?',
            choices: ['40 %', '45 %', '50 %'],
            answer: 1,
            why: 'Vous avez déjà posté 1 bb. Vous payez 9 bb pour un pot final de 20 : 9 / 20 = 45 %.',
          },
        },
        {
          type: 'cards',
          hole: 'Kh5c',
          caption:
            'Contre la range ci-dessus, K-5 dépareillé a environ 45 % : c’est la limite, et l’équilibre suit. K-4 dépareillé, vers 44 %, se couche de justesse.',
        },
        { type: 'title', text: 'Les limites du tableau' },
        {
          type: 'list',
          items: [
            'À 6 joueurs, UTG a cinq joueurs derrière lui. Il doit mettre à tapis avec bien moins de mains.',
            'Vers 15 à 20 bb, une petite relance se défend aussi. Le calcul ne la compare pas.',
            'Si l’adversaire suit trop peu, poussez plus large. S’il suit trop, retirez vos mains les plus faibles.',
          ],
        },
        {
          type: 'key',
          text: 'Tapis court : prenez l’initiative, poussez plus large que vous ne suivez, et vérifiez que vos hypothèses correspondent à la table.',
        },
      ],
      quiz: [
        {
          prompt:
            'Tête-à-tête en petite blinde, on met à tapis ou on se couche. Que fait l’équilibre avec cette main ?',
          hole: 'Qh8c',
          choices: [
            'Tapis à 10 bb comme à 15 bb',
            'Il se couche à 10 bb comme à 15 bb',
            'Tapis à 10 bb, il se couche à 15 bb',
          ],
          answer: 2,
          why: 'À 10 bb, la range descend jusqu’à Q-7 dépareillé. À 15 bb, elle s’arrête à Q-9 : on risque plus pour gagner les mêmes blindes.',
        },
        {
          prompt: 'Pourquoi peut-on mettre à tapis avec des mains qui ne suivraient pas un tapis ?',
          choices: [
            'Parce que l’adversaire peut se coucher',
            'Parce que la petite blinde a une meilleure cote',
            'Parce que ces mains gagnent plus souvent quand on les joue en premier',
          ],
          answer: 0,
          why: 'Les blindes gagnées sans abattage compensent les fois où vous êtes suivi. À l’abattage, vous n’êtes pas favori pour autant : à 10 bb, Q-8 dépareillé n’a que 37 % environ contre les mains qui suivent.',
        },
        {
          prompt:
            'Vous êtes UTG à 6 joueurs avec 10 bb. Pouvez-vous utiliser la range tête-à-tête de cette leçon ?',
          choices: [
            'Oui, seul le nombre de blindes compte',
            'Non, il faut jouer bien plus serré',
            'Non, il faut jouer encore plus large',
          ],
          answer: 1,
          why: 'Cinq joueurs peuvent encore trouver une bonne main derrière vous. La solution citée ne vaut que contre un seul adversaire.',
        },
      ],
      facts: [
        {
          claim: 'K-5 dépareillé contre la range de tapis à 10 bb',
          hero: 'Kh5c',
          villain: PUSH_10,
          board: '',
          equity: 0.454,
        },
        {
          claim: 'K-4 dépareillé contre la range de tapis à 10 bb',
          hero: 'Kh4c',
          villain: PUSH_10,
          board: '',
          equity: 0.444,
        },
        {
          claim:
            'Q-8 dépareillé quand il est suivi à 10 bb : moins que les 45 % requis pour suivre',
          hero: 'Qh8c',
          villain: CALL_10,
          board: '',
          equity: 0.368,
        },
      ],
    },
    {
      id: 's-adapter-aux-profils',
      title: 'S’adapter aux profils',
      summary: 'Modifier votre jeu à partir de ce que vous observez, sans vous emballer.',
      minutes: 7,
      requires: ['miser-pour-la-valeur', 'bluffer'],
      concepts: ['valeur', 'bluff'],
      blocks: [
        {
          type: 'text',
          text: 'Une stratégie solide marche contre tout le monde. Pour gagner davantage contre un joueur précis, il faut s’en écarter dans la direction de ses erreurs.',
        },
        {
          type: 'table',
          head: ['Ce que vous observez', 'Ajustement'],
          rows: [
            ['Il paie trop', 'Bluffez moins, misez plus de mains pour la valeur'],
            ['Il se couche trop', 'Bluffez plus, sans miser plus gros que nécessaire'],
            ['Il mise et relance trop', 'Payez davantage avec vos mains moyennes'],
            ['Il relance très rarement', 'Prenez ses relances au sérieux'],
          ],
          caption: 'Ce sont des directions, pas des règles absolues. L’ampleur dépend de l’erreur.',
        },
        { type: 'title', text: 'Le même bluff, deux résultats' },
        {
          type: 'text',
          text: 'Vous bluffez à 5 bb dans un pot de 10 bb, sans aucune équité. Contre un joueur qui se couche 60 % du temps, vous gagnez 0,6 × 10 − 0,4 × 5 = 4 bb en moyenne. Contre un joueur qui se couche 20 % du temps, vous perdez 2 bb. Vos cartes n’ont pas changé.',
        },
        {
          type: 'cards',
          hole: 'Ah9s',
          board: 'AcJd6s4h2c',
          caption:
            'Rivière, vous parlez en dernier. Contre un joueur qui paie avec tous ses valets, misez. Contre un joueur qui ne paie qu’avec de meilleurs as, dites parole.',
        },
        {
          type: 'check',
          question: {
            prompt:
              'Un joueur s’est couché 6 fois sur 10 face à vos mises. Que pouvez-vous conclure ?',
            choices: [
              'Il se couche 60 % du temps, bluffez-le sans retenue',
              'Rien du tout, il faut oublier cette observation',
              'C’est un indice faible, à confirmer',
            ],
            answer: 2,
            why: 'Avec 10 observations, sa vraie fréquence peut raisonnablement se situer entre 31 % et 83 %. Ajustez un peu, puis continuez d’observer.',
          },
        },
        { type: 'title', text: 'Combien d’observations ?' },
        {
          type: 'text',
          text: 'Avec 60 abandons sur 100, l’intervalle à 95 % va encore de 50 % à 69 %. Une seule main montrée à l’abattage en dit parfois plus qu’un pourcentage : elle révèle une ligne entière.',
        },
        {
          type: 'text',
          text: 'S’adapter a un coût. Si vous bluffez plus, un adversaire attentif peut payer plus. Changez une chose à la fois et revenez à votre jeu de base quand l’indice disparaît. Contre un inconnu, restez sur ce jeu de base.',
        },
        {
          type: 'key',
          text: 'Observez, formulez une hypothèse, ajustez un peu, vérifiez. Plus l’échantillon est petit, plus l’ajustement doit l’être.',
        },
      ],
      quiz: [
        {
          prompt:
            'Un adversaire paie presque toutes les mises, même avec de petites paires. Quel ajustement est le plus sûr ?',
          choices: [
            'Miser pour la valeur avec plus de mains et bluffer moins',
            'Bluffer plus gros pour enfin le faire coucher',
            'Attendre les mains très fortes et dire parole avec les autres',
          ],
          answer: 0,
          why: 'Des mains moyennes sont maintenant payées par moins bien. N’attendre que les mains très fortes laisse passer beaucoup de mises gagnantes.',
        },
        {
          prompt:
            'Un joueur qui ne relance presque jamais relance gros votre mise à la rivière. Vous avez une top paire. Quel est le meilleur choix par défaut ?',
          choices: [
            'Payer, car une top paire est trop forte pour partir',
            'Se coucher',
            'Relancer à tapis',
          ],
          answer: 1,
          why: 'Sa relance contient très peu de bluffs et presque aucune main moins forte. Contre un joueur agressif, la même relance mériterait un vrai calcul.',
        },
        {
          prompt: 'Que risquez-vous en vous écartant beaucoup de votre jeu de base ?',
          choices: [
            'Rien, si votre première lecture est la bonne',
            'De ne plus pouvoir calculer la cote du pot',
            'De devenir vous-même facile à exploiter',
          ],
          answer: 2,
          why: 'Tout écart crée une faiblesse dans l’autre sens. Et même une bonne lecture peut cesser d’être vraie si l’adversaire change.',
        },
      ],
    },
    {
      id: 'theorie-des-tournois',
      title: 'Théorie des tournois',
      summary: 'Comprendre pourquoi doubler son tapis ne double pas sa valeur.',
      minutes: 9,
      requires: ['equite', 'jouer-un-tapis-court'],
      concepts: ['tapis-court'],
      blocks: [
        {
          type: 'text',
          text: 'Cette leçon est purement théorique : l’application n’organise aucun tournoi. Mais l’idée éclaire la notion de risque. Hors tournoi, un jeton vaut toujours un jeton. En tournoi, seules les places finales comptent. Dès que plusieurs places sont récompensées, la valeur d’un tapis n’est plus proportionnelle à sa taille.',
        },
        { type: 'title', text: 'Le modèle ICM' },
        {
          type: 'text',
          text: 'L’ICM estime la part de dotation que vaut chaque tapis. Son hypothèse : la chance de finir premier est égale à votre part des jetons. On retire ensuite ce joueur et on recommence pour la deuxième place, puis la troisième.',
        },
        {
          type: 'table',
          head: ['Part des jetons', '1er', '2e', '3e', 'Valeur du tapis'],
          rows: [
            ['50 %', '50,0 %', '33,9 %', '16,1 %', '38,39'],
            ['30 %', '30,0 %', '37,5 %', '32,5 %', '32,75'],
            ['20 %', '20,0 %', '28,6 %', '51,4 %', '28,86'],
          ],
          caption: 'Trois joueurs, dotation de 100 points partagée en 50, 30 et 20.',
        },
        {
          type: 'text',
          text: 'Le plus gros tapis détient la moitié des jetons, mais 38 % de la dotation seulement. Le plus petit en détient 20 % et vaut presque 29 %, car il est déjà sûr de la troisième place.',
        },
        {
          type: 'check',
          question: {
            prompt:
              'Quatre joueurs ont le même tapis. La dotation de 100 points récompense trois places : 50, 30 et 20. Que vaut chaque tapis ?',
            choices: ['20 points', '25 points', '33 points'],
            answer: 1,
            why: 'Les quatre situations sont identiques : chacun vaut un quart de 100 points, même si un joueur finira sans rien.',
          },
        },
        { type: 'title', text: 'La bulle' },
        {
          type: 'text',
          text: 'La **bulle** est le moment où la prochaine élimination est la dernière sans récompense. Gardons ces quatre tapis égaux. Vous jouez votre tapis et vous gagnez : il reste trois joueurs, et vous avez la moitié des jetons. Vous finissez premier 1 fois sur 2, deuxième 1 fois sur 3, troisième 1 fois sur 6. Votre tapis vaut 25 + 10 + 3,33 = **38,33 points**.',
        },
        {
          type: 'cards',
          hole: 'JhJc',
          rival: 'AsKd',
          caption:
            'Votre tapis a doublé, mais sa valeur passe de 25 à 38,33. Pour risquer 25 points, il faut 25 / 38,33 = 65 % d’équité. Cette paire n’en a que 57 % environ.',
        },
        {
          type: 'text',
          text: 'Sans l’enjeu des places, 50 % suffiraient et vous paieriez. Ici, vous vous couchez. Le calcul néglige les blindes, la position et le niveau des joueurs : c’est un modèle, pas une vérité. Il montre surtout qu’il est moins risqué de **mettre** à tapis que de **suivre** : l’autre craint aussi l’élimination et se couche plus souvent.',
        },
        {
          type: 'key',
          text: 'En tournoi, les jetons perdus valent plus que les jetons gagnés. Près de la bulle, suivez un tapis avec une range plus serrée.',
        },
      ],
      quiz: [
        {
          prompt:
            'Trois joueurs à tapis égaux, deux places récompensées à 50 points chacune. Vous pouvez jouer tout votre tapis contre un seul adversaire. Quelle équité faut-il, sans compter les blindes ?',
          choices: ['50 %', '58 %', '67 %'],
          answer: 2,
          why: 'En vous couchant, vous valez 100 / 3 = 33,3 points. En gagnant, vous êtes sûr de 50. Il faut donc 33,3 / 50 = 67 %.',
        },
        {
          prompt:
            'Plusieurs places sont récompensées. Dans le modèle ICM, que se passe-t-il quand vous doublez votre tapis ?',
          choices: [
            'Sa valeur augmente, mais elle ne double pas',
            'Sa valeur double exactement',
            'Sa valeur ne change pas tant que personne n’est éliminé',
          ],
          answer: 0,
          why: 'Vous ne pouvez gagner qu’une seule place, même avec tous les jetons. Chaque jeton ajouté vaut donc un peu moins que le précédent.',
        },
        {
          prompt:
            'Près de la bulle, un gros tapis met la pression sur un tapis moyen. Pourquoi est-ce efficace ?',
          choices: [
            'Le gros tapis reçoit de meilleures cartes',
            'Le tapis moyen risque l’élimination et doit suivre plus serré',
            'Le tapis moyen a une meilleure cote pour suivre',
          ],
          answer: 1,
          why: 'Le tapis moyen peut tout perdre juste avant une place récompensée. Le gros tapis, lui, survit s’il perd le coup.',
        },
      ],
      facts: [
        {
          claim: 'Paire de valets contre as-roi dépareillé, avant le flop',
          hero: 'JhJc',
          villain: 'AsKd',
          board: '',
          equity: 0.57,
        },
      ],
    },
    {
      id: 'mental-et-jeu-responsable',
      title: 'Mental et jeu responsable',
      summary: 'Juger vos décisions plutôt que vos résultats et savoir vous arrêter.',
      minutes: 6,
      requires: [],
      concepts: [],
      blocks: [
        {
          type: 'text',
          text: 'Au poker, une bonne décision peut perdre et une mauvaise peut gagner. Si vous jugez votre jeu sur le dernier coup, vous apprendrez souvent la mauvaise leçon.',
        },
        { type: 'title', text: 'La variance, en chiffres' },
        {
          type: 'cards',
          hole: 'AsAh',
          rival: 'KdKc',
          caption:
            'As contre rois avant le flop : environ 81 % d’équité. C’est énorme, et vous perdez presque une fois sur cinq.',
        },
        {
          type: 'text',
          text: 'Jouez ce duel cinq fois. La chance de perdre au moins une fois est de 1 − 0,81⁵, soit environ 65 %. Perdre avec les as n’est donc pas une anomalie. C’est attendu, et cela ne dit rien de votre jeu.',
        },
        {
          type: 'check',
          question: {
            prompt:
              'Vous mettez à tapis avec 80 % d’équité et vous perdez. Que faut-il revoir en priorité ?',
            choices: [
              'Rien d’urgent : la décision était bonne avec ces informations',
              'La décision, puisqu’elle a fait perdre le coup',
              'Votre style, pour éviter les tapis à l’avenir',
            ],
            answer: 0,
            why: 'Une décision se juge avec ce que l’on savait au moment de la prendre. À 80 %, vous perdez une fois sur cinq en jouant bien.',
          },
        },
        { type: 'title', text: 'Rester concentré' },
        {
          type: 'list',
          items: [
            'Fixez une durée avant de commencer et faites une pause toutes les heures environ.',
            'Avant chaque action importante, énoncez votre raison en une phrase.',
            'Notez les coups qui vous troublent. Relisez-les plus tard, à froid.',
            'Arrêtez-vous si vous jouez pour vous venger d’un coup, si vous accélérez ou si vous êtes fatigué.',
          ],
        },
        { type: 'title', text: 'Jeu responsable' },
        {
          type: 'text',
          text: 'Cette application est un outil d’étude, **sans argent**. Bien réussir ses exercices ne promet aucun gain ailleurs. Si vous jouez un jour pour de l’argent, respectez la loi et l’âge requis là où vous vivez. Fixez d’avance une limite de temps et une somme que vous pouvez perdre sans conséquence. Quatre signes doivent vous alerter :',
        },
        {
          type: 'list',
          items: [
            'Jouer pour récupérer ce que l’on a perdu.',
            'Cacher à ses proches le temps ou l’argent consacré au jeu.',
            'Emprunter, ou utiliser l’argent des dépenses courantes.',
            'Se sentir irritable ou anxieux quand on ne joue pas.',
          ],
        },
        {
          type: 'key',
          text: 'Jugez la décision, pas le résultat. Et si l’un des quatre signes vous parle, arrêtez de jouer et parlez-en à un proche ou à un professionnel de santé.',
        },
      ],
      quiz: [
        {
          prompt: 'Quelle question aide le plus à progresser après un gros pot perdu ?',
          choices: [
            'Comment aurais-je pu gagner ce coup précis ?',
            'Mon raisonnement était-il bon avec ce que je savais ?',
            'Quand vais-je regagner ces jetons ?',
          ],
          answer: 1,
          why: 'La première question utilise des cartes que vous ne pouviez pas voir. La troisième pousse à jouer sous le coup de l’émotion.',
        },
        {
          prompt:
            'Avec 60 % d’équité à chaque fois, vous perdez trois tapis indépendants de suite. Est-ce la preuve d’un problème dans votre jeu ?',
          choices: [
            'Oui, c’est pratiquement impossible',
            'Oui, un bon joueur aurait évité au moins un de ces coups',
            'Non, cela arrive environ 6 fois sur 100',
          ],
          answer: 2,
          why: '0,4 × 0,4 × 0,4 = 6,4 %. C’est peu fréquent mais normal, et trois coups ne suffisent pas pour juger un niveau.',
        },
        {
          prompt:
            'Vous venez de perdre un gros coup et vous voulez relancer chaque main pour vous refaire. Quelle est la meilleure décision ?',
          choices: [
            'Faire une pause ou terminer la séance',
            'Continuer en vous promettant de jouer mieux',
            'Jouer plus vite pour oublier ce coup',
          ],
          answer: 0,
          why: 'L’envie de se refaire dégrade les décisions. Le jeu sera encore là plus tard, et votre jugement sera meilleur.',
        },
      ],
      facts: [
        {
          claim: 'Paire d’as contre paire de rois, avant le flop',
          hero: 'AsAh',
          villain: 'KdKc',
          board: '',
          equity: 0.813,
        },
      ],
    },
  ],
};
