import type { Card } from '../domain/cards.ts';
import type { SolverMove } from './solver.ts';

/**
 * Une table de 2 à 9 joueurs, telle que la rejoue le moteur de règles du solveur (`solver/src/table.rs`).
 * Montants en centièmes de grosse blinde. Une place est un rang dans le sens du jeu.
 */
export interface TableSetup {
  button: number;
  /** Tapis avant les mises forcées, un par joueur. */
  stacks: number[];
  small: number;
  big: number;
  /** Ante de chacun, puis ante de toute la table payée par la grosse blinde. */
  ante: number;
  bigAnte: number;
  /** Straddles des places qui suivent la grosse blinde. */
  straddles: number[];
  /** Argent déjà au milieu, que personne ne reprend. */
  dead: number;
  rake: { rate: number; cap: number; noFlopNoDrop: boolean };
}

/** Prix d'un tournoi : places payées du premier au dernier, et prime sur chaque tête. */
export interface TablePrizes {
  places: number[];
  kind: 'aucune' | 'ko' | 'pko';
  heads: number[];
}

/** Un coup à deux dans un tournoi, vu du début du calcul. */
export interface Duel {
  setup: TableSetup;
  prizes: TablePrizes;
  /** Tapis de toute la table à ce moment. */
  stacks: number[];
  /** Places des deux joueurs, celui qui parle le premier d'abord. */
  seats: [number, number];
}

export const MAX_SEATS = 9;

export interface TableState {
  phase: 'mises' | 'carte' | 'suite' | 'abattage' | 'gagne';
  /** 0 préflop, 1 flop, 2 turn, 3 rivière. */
  street: number;
  toAct: number;
  current: number;
  /** Plus petite relance permise au-dessus de la mise en cours. */
  step: number;
  raises: number;
  leader: number | null;
  pot: number;
  legal: { fold: boolean; check: boolean; call: number; raise: [number, number] | null };
  seats: { stack: number; bet: number; put: number; folded: boolean }[];
}
export interface TableEnd {
  pots: { amount: number; seats: number[] }[];
  /** Mise que personne n'a suivie, rendue à sa place. */
  returned: { seat: number; amount: number } | null;
  rake: number;
  /** Connus quand un seul joueur reste ou que toutes les cartes sont données. */
  stacks: number[] | null;
  /** Valeur de chacun en tournoi, dans l'unité des prix. */
  values: number[] | null;
}
export interface Replay {
  /** État avant chaque action, puis à la fin. */
  states: TableState[];
  end: TableEnd | null;
}

const nine = (list: readonly number[]) => Array.from({ length: MAX_SEATS }, (_, i) => list[i] ?? 0);
const sized = (list: readonly number[]) => [list.length, ...list];

export const encodeSetup = (s: TableSetup): number[] => [
  s.stacks.length,
  s.button,
  ...nine(s.stacks),
  s.small,
  s.big,
  s.ante,
  s.bigAnte,
  ...nine(s.straddles),
  s.dead,
  s.rake.rate,
  s.rake.cap,
  Number(s.rake.noFlopNoDrop),
];
const encodePrizes = (p: TablePrizes): number[] => [
  ...sized(p.places),
  ['aucune', 'ko', 'pko'].indexOf(p.kind),
  ...nine(p.heads),
];
export const encodeDuel = (d: Duel): number[] => [
  ...encodeSetup(d.setup),
  ...encodePrizes(d.prizes),
  ...nine(d.stacks),
  ...d.seats,
];
export const encodeMaybePrizes = (p: TablePrizes | null): number[] =>
  p ? [1, ...encodePrizes(p)] : [0];
export const encodeActs = (acts: readonly SolverMove[]): number[] => [
  acts.length,
  ...acts.flatMap((a) =>
    a.type === 'bet' ? [3, a.to] : [['fold', 'check', 'call'].indexOf(a.type), 0],
  ),
];

export function encodeReplay(
  setup: TableSetup,
  prizes: TablePrizes | null,
  board: readonly Card[],
  acts: readonly SolverMove[],
  hands: readonly (readonly [Card, Card] | null)[] = [],
): Float32Array {
  return Float32Array.from([
    ...encodeSetup(setup),
    ...encodeMaybePrizes(prizes),
    ...sized(board),
    ...encodeActs(acts),
    ...Array.from({ length: MAX_SEATS }, (_, i) => hands[i] ?? [-1, -1]).flat(),
  ]);
}

export const decodeMove = (type: number, to: number): SolverMove =>
  type === 3 ? { type: 'bet', to } : { type: (['fold', 'check', 'call'] as const)[type] };

export function decodeReplay(
  data: Float32Array,
  players: number,
  acts: number,
  prizes: boolean,
): Replay {
  let at = 0;
  const next = () => data[at++];
  const list = (n: number) => Array.from({ length: n }, next);
  const states = Array.from({ length: acts + 1 }, (): TableState => {
    const [phase, street, toAct, current, step, raises, leader, pot] = list(8);
    const [fold, check, call, low, high] = list(5);
    return {
      phase: (['mises', 'carte', 'suite', 'abattage', 'gagne'] as const)[phase],
      street,
      toAct,
      current,
      step,
      raises,
      leader: leader < 0 ? null : leader,
      pot,
      legal: {
        fold: fold > 0,
        check: check > 0,
        call,
        raise: low < 0 ? null : [low, high],
      },
      seats: Array.from({ length: players }, () => {
        const [stack, bet, put, folded] = list(4);
        return { stack, bet, put, folded: folded > 0 };
      }),
    };
  });
  if (at === data.length) return { states, end: null };
  const pots = Array.from({ length: next() }, () => {
    const [amount, mask] = list(2);
    const seats = Array.from({ length: players }, (_, i) => i).filter((i) => (mask >> i) & 1);
    return { amount, seats };
  });
  const [seat, amount, rake, known] = list(4);
  return {
    states,
    end: {
      pots,
      returned: seat < 0 ? null : { seat, amount },
      rake,
      stacks: known ? list(players) : null,
      values: known && prizes ? list(players) : null,
    },
  };
}

/** Positions, de la première à parler avant le flop à la grosse blinde. */
const NAMES = ['UTG', 'UTG+1', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
/** Nom d'une place. À moins de neuf joueurs, les premières positions manquent. */
export function seatName(seat: number, button: number, players: number): string {
  const after = (seat - button + players) % players;
  if (players === 2) return after ? 'BB' : 'BTN';
  if (after === 0) return 'BTN';
  if (after <= 2) return after === 1 ? 'SB' : 'BB';
  if (after === 3 && players >= 6) return 'UTG';
  return NAMES[6 - (players - after)];
}

/** Places encore dans le coup. */
export const alive = (s: TableState): number[] => s.seats.flatMap((x, i) => (x.folded ? [] : [i]));

/** Ordre de parole après le flop : première place à gauche du bouton d'abord. */
export const postflopOrder = (seats: readonly number[], button: number, players: number) =>
  [...seats].sort(
    (a, b) => ((a - button - 1 + players) % players) - ((b - button - 1 + players) % players),
  );

export const sameMove = (a: SolverMove, b: SolverMove): boolean =>
  a.type === b.type && (a.type !== 'bet' || a.to === (b as { to: number }).to);
