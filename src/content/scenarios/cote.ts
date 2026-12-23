import { spot } from './build.ts';

/** Tirages et cote du pot. */
export const COTE = [
  spot({
    id: 'tirage-couleur-max-flop',
    title: 'Tirage couleur face à une demi-mise',
    difficulty: 1,
    concepts: ['cote-du-pot', 'tirages'],
    hole: 'AhJh',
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
];
