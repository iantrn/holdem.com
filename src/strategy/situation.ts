import type { Card } from '../domain/cards.ts';
import { cellOfCards } from './ranges.ts';
import type { SolverMove } from './solver.ts';
import type { TablePrizes, TableSetup } from './table.ts';

/** Question posée au solveur de table : un coup de 2 à 9 joueurs, jusqu'à la décision à étudier. */
export interface Situation {
  format: Format;
  setup: TableSetup;
  prizes: TablePrizes | null;
  /** Cartes déjà tombées. */
  board: Card[];
  /** Actions depuis le début du coup, sans les mises forcées. */
  acts: SolverMove[];
  /** Ranges au flop déjà connues, par place et par type de main. `null` : couchée. Sans elles, une table les donne. */
  ranges?: (number[] | null)[];
}
export const FORMATS = ['cash', 'mtt', 'sng', 'spin', 'ko', 'pko'] as const;
export type Format = (typeof FORMATS)[number];

/**
 * Ce que vaut une réponse. Au-delà de deux joueurs, aucune n'est garantie proche d'un équilibre.
 * `resolu` : calculé pour cette situation. `precalcule` : calculé d'avance pour une situation proche.
 */
export type Label =
  'resolu' | 'precalcule' | 'approximation' | 'sans-garantie' | 'heuristique' | 'non-couvert';

export type Method =
  /** Table préflop apprise à plusieurs, ou coup entier à deux. */
  | 'table-preflop'
  | 'duel-preflop'
  | 'table-flop'
  /** Calcul en direct à deux, puis à trois sur une seule rue. */
  | 'duel'
  | 'rue'
  | 'regles';

/** Un écart entre la situation posée et celle qui a été calculée. `from` : posée, `to` : calculée. */
export interface Gap {
  kind:
    | 'tapis'
    | 'profondeur'
    | 'mise'
    | 'part'
    | 'ante'
    | 'prelevement'
    | 'ranges'
    | 'places'
    | 'prix'
    /** Un joueur a fait un geste que le calcul ne joue presque jamais : sa range n'a pas été réduite. */
    | 'inattendu'
    /** Des ranges viennent d'un calcul sans garantie ou de règles d'équité, faute de table. */
    | 'estimees';
  from: number;
  to: number;
}
export interface Distance {
  /** Plus grand écart relatif : 0,25 veut dire 25 %. */
  value: number;
  gaps: Gap[];
}

export interface Abstraction {
  /** Classes de mains : 169 types avant le flop, groupes d'équité à trois, sinon chaque paire de cartes. */
  hands: number;
  /** Tailles de mise proposées, en part du pot. Vide : celles de la table. */
  bets: number[];
  /** Turns et rivières gardés. `null` : toutes les cartes. */
  sample: [number, number] | null;
  /** Où le calcul cesse de permettre des mises. */
  depth: 'fin' | 'sans-riviere' | 'rue';
}

export interface Answer {
  /** Place qui parle. */
  seat: number;
  moves: SolverMove[];
  /** Fréquence de chaque action pour chaque paire de cartes. `NaN` : cette main n'arrive jamais ici. */
  play: Float32Array[];
  /** Part de chaque paire de cartes encore présente chez ce joueur. */
  range: Float32Array;
  /** Gain moyen de chaque action, compté depuis cette décision, en centièmes de grosse blinde. */
  gains: Float32Array[] | null;
  label: Label;
  method: Method;
  /**
   * Écart à l'équilibre du jeu calculé : part du pot de cette rue, ou centièmes de grosse blinde par coup
   * entier. `null` : non mesuré.
   */
  gap: { value: number; of: 'pot' | 'coup' } | null;
  /** Itérations, ou donnes tirées au sort. */
  iterations: number;
  abstraction: Abstraction;
  /** `null` : le calcul porte sur la situation posée. */
  distance: Distance | null;
  /** Les cartes des joueurs couchés sont-elles retirées du paquet selon leur range ? */
  deadCards: boolean;
}

export const COMBOS = 1326;
export const comboIndex = (x: Card, y: Card): number =>
  x < y ? (y * (y - 1)) / 2 + x : (x * (x - 1)) / 2 + y;
/** Les 1 326 paires de cartes, dans l'ordre du solveur. */
export const PAIRS: readonly (readonly [Card, Card])[] = Array.from({ length: 52 }, (_, b) =>
  Array.from({ length: b }, (_, a) => [a, b] as const),
).flat();
/** Case de la grille de chaque paire de cartes. */
export const CELL_OF: Uint8Array = Uint8Array.from(PAIRS, ([a, b]) => cellOfCards(a, b));

/** Étend 169 cases aux 1 326 paires de cartes. */
export const spread = (cells: ArrayLike<number>): Float32Array =>
  Float32Array.from(CELL_OF, (c) => cells[c]);
/** Sous cette part, une action ne dit plus rien de la range : le calcul ne la joue pour ainsi dire jamais. */
const HARDLY = 0.002;
const UNEXPECTED: Gap = { kind: 'inattendu', from: 0, to: 1 };
export const GUESSED: Gap = { kind: 'estimees', from: 0, to: 1 };
/** Ajoute des écarts sans répéter ceux qui y sont déjà. */
export function addGaps(to: Gap[], more: readonly Gap[]): void {
  for (const g of more)
    if (!to.some((x) => x.kind === g.kind && x.from === g.from && x.to === g.to)) to.push(g);
}
/** Range après des actions. Vide ou presque, elle ne sert à rien : on garde celle d'avant et on le note. */
export function keepSome(before: Float32Array, after: Float32Array, gaps: Gap[]): Float32Array {
  const sum = (r: Float32Array) => r.reduce((a, b) => a + b, 0);
  if (sum(after) >= HARDLY * sum(before)) return after;
  addGaps(gaps, [UNEXPECTED]);
  return before;
}
/** Retire les mains qui touchent le tableau. */
export const without = (range: Float32Array, board: readonly Card[]): Float32Array =>
  range.map((w, i) => (PAIRS[i].some((c) => board.includes(c)) ? 0 : w));

/** Écarts qui se signalent sans se mesurer. */
const UNMEASURED: Gap['kind'][] = ['places', 'prix', 'prelevement', 'inattendu', 'estimees'];
export const distanceOf = (gaps: Gap[]): Distance => ({
  value: gaps.reduce((m, { kind, from, to }) => {
    if (from === to || UNMEASURED.includes(kind)) return m;
    const [low, high] = from < to ? [from, to] : [to, from];
    return Math.max(m, low > 0 ? high / low - 1 : 1);
  }, 0),
  gaps: gaps.filter((g) => g.from !== g.to),
});

/** Moyenne d'une réponse par case de la grille, pondérée par les mains présentes. */
export function byCell(answer: Pick<Answer, 'range' | 'play'>): {
  presence: number[];
  mix: number[][];
} {
  const zero = () => new Array<number>(169).fill(0);
  const [count, presence] = [zero(), zero()];
  const mix = answer.play.map(zero);
  const top = answer.range.reduce((m, x) => Math.max(m, x), 0) || 1;
  answer.range.forEach((w, i) => {
    const c = CELL_OF[i];
    count[c]++;
    if (!(w > 0) || Number.isNaN(answer.play[0]?.[i])) return;
    presence[c] += w / top;
    answer.play.forEach((row, a) => (mix[a][c] += (row[i] * w) / top));
  });
  return {
    presence: presence.map((p, c) => p / count[c]),
    mix: mix.map((row) => row.map((x, c) => (presence[c] > 0 ? x / presence[c] : 0))),
  };
}

/** Part de chaque action sur toute la range présente. */
export function frequencies(answer: Pick<Answer, 'range' | 'play'>): number[] {
  let total = 0;
  const sums = answer.play.map(() => 0);
  answer.range.forEach((w, i) => {
    if (!(w > 0) || Number.isNaN(answer.play[0]?.[i])) return;
    total += w;
    answer.play.forEach((row, a) => (sums[a] += row[i] * w));
  });
  return sums.map((s) => (total > 0 ? s / total : 0));
}
