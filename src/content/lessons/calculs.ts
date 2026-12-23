import type { Course } from '../types.ts';

export const CALCULS: Course = {
  id: 'calculs',
  title: 'Les calculs utiles',
  level: 'Débutant',
  summary: 'Compter ses outs, lire une cote et savoir si payer est rentable.',
  lessons: [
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
          equity: 0.46,
          tolerance: 0.03,
        },
      ],
    },
  ],
};
