import type { Card } from '../domain/cards.ts';
import { CELLS, cellOfCards, type Combos } from './ranges.ts';
import { encodeDuel, type Duel } from './table.ts';

/**
 * Données échangées avec le solveur (dossier `solver/`, en Rust) et lecture de ses résultats.
 * Joueur 0 : hors de position. Joueur 1 : en position. Montants en centièmes de grosse blinde.
 */

export interface StreetSizes {
  /** Mises et relances, en part du pot. */
  bets: number[];
  raises: number[];
  allIn: boolean;
}

export interface Problem {
  board: Card[];
  ranges: [Combos, Combos];
  pot: number;
  /** Tapis effectif restant. */
  stack: number;
  /** Tailles de chaque joueur, au flop, au turn et à la rivière. */
  sizes: [Sizing, Sizing];
  /** Mises et relances au plus par rue. */
  maxRaises: number;
  /** Autorise le joueur hors de position à miser dans l'agresseur. */
  donk: boolean;
  /** Dernier à avoir misé avant le début du calcul. */
  leader: Seat | null;
  /** Prélèvement sur le pot final : une part, et un plafond en centièmes de grosse blinde. */
  rake: { rate: number; cap: number };
  /** Turns, puis rivières par turn, gardés pour aller vite. `null` : toutes les cartes. */
  sample: [number, number] | null;
  /** Décisions imposées sur la rue de départ. */
  locks: Lock[];
  /** Calcul en 32 bits avec les réglages exacts de DCFR : plus précis, deux fois plus de mémoire. */
  wide?: boolean;
  /** Part du tapis à partir de laquelle une mise devient un tapis. */
  allInFrom?: number | undefined;
  /** Coup de tournoi : les gains se comptent en part des prix, ramenée à l'échelle du pot. */
  duel?: Duel | undefined;
}
export type Sizing = [StreetSizes, StreetSizes, StreetSizes];
export interface Lock {
  /** Rangs des actions jouées depuis le début. */
  path: number[];
  /** Fréquence de chaque action, par main. */
  strategy: Float32Array[];
}

const COMBOS = 1326;
const MIN_BET = 100;
/** Une mise qui engage au moins cette part du tapis devient un tapis. */
export const ALL_IN_FROM = 0.85;

/** Ordre des champs : voir `create` dans solver/src/wasm.rs. */
export function encodeProblem(p: Problem): Float32Array {
  const sized = (list: ArrayLike<number>) => [list.length, ...Array.from(list)];
  const weights = p.ranges.map(({ a, b, weight }) => {
    const out = new Float32Array(COMBOS);
    a.forEach((x, i) => {
      const [low, high] = x < b[i] ? [x, b[i]] : [b[i], x];
      out[(high * (high - 1)) / 2 + low] = weight[i];
    });
    return out;
  });
  return Float32Array.from([
    ...sized(p.board),
    p.pot,
    p.stack,
    MIN_BET,
    p.maxRaises,
    p.allInFrom ?? ALL_IN_FROM,
    Number(p.donk),
    p.leader ?? -1,
    p.rake.rate,
    p.rake.cap,
    ...(p.sample ?? [0, 0]),
    ...p.sizes.flat().flatMap((s) => [...sized(s.bets), ...sized(s.raises), Number(s.allIn)]),
    ...sized(weights[0]),
    ...sized(weights[1]),
    Number(p.wide ?? false),
    ...(p.duel ? [1, ...encodeDuel(p.duel)] : [0]),
  ]);
}

export interface SolverHands {
  cards: [Card, Card][];
  weight: Float32Array;
}
export function decodeHands(data: Float32Array): SolverHands {
  const count = data.length / 3;
  return {
    cards: Array.from({ length: count }, (_, i) => [data[3 * i], data[3 * i + 1]]),
    weight: Float32Array.from({ length: count }, (_, i) => data[3 * i + 2]),
  };
}

export type SolverMove = { type: 'fold' | 'check' | 'call' } | { type: 'bet'; to: number };
export type Seat = 0 | 1;

export interface Decision {
  player: Seat;
  moves: SolverMove[];
  /** Fréquence de chaque action, par main : `strategy[action][main]`. */
  strategy: Float32Array[];
  /** Gain moyen de chaque action, par main, compté depuis le début du calcul. NaN si impossible. */
  gains: Float32Array[];
  /** Gain moyen de l'adversaire, par main. */
  other: Float32Array;
}

export interface Spot {
  id: number;
  kind: 'action' | 'chance' | 'fold' | 'showdown';
  /** 0 flop, 1 turn, 2 rivière. */
  street: number;
  /** Jetons ajoutés par chaque joueur depuis le début du calcul. */
  put: [number, number];
  /** Probabilité que chaque main arrive ici. */
  reach: [Float32Array, Float32Array];
  decision?: Decision | undefined;
}

export function decodeSpot(data: Float32Array, hands: [number, number]): Spot {
  let at = 0;
  const take = (n: number) => data.slice(at, (at += n));
  const [id, kind, street, put0, put1] = take(5);
  const spot: Spot = {
    id,
    kind: (['action', 'chance', 'fold', 'showdown'] as const)[kind],
    street,
    put: [put0, put1],
    reach: [take(hands[0]), take(hands[1])],
  };
  if (at === data.length) return spot;
  const [player, count] = take(2) as unknown as [Seat, number];
  const moves = Array.from({ length: count }, (): SolverMove => {
    const [type, to] = take(2);
    return type === 3 ? { type: 'bet', to } : { type: (['fold', 'check', 'call'] as const)[type] };
  });
  const rows = () => moves.map(() => take(hands[player]));
  spot.decision = {
    player,
    moves,
    strategy: rows(),
    gains: rows(),
    other: take(hands[1 - player]),
  };
  return spot;
}

/**
 * Perte moyenne et pire perte des décisions de flop prises en une seconde, en part du pot. Mesurées par
 * `cargo run --release --example seconde` : ces décisions sont imposées, tout le reste est résolu avec
 * toutes les cartes.
 */
export const FLOP_LOSS = { flops: 8, mean: 0.009, worst: 0.0195 };

/* Lecture d'une décision */

/** Fréquence d'une action sur toute la range, et gain moyen des mains qui la jouent. */
export interface MoveSummary {
  frequency: number;
  /** Gain moyen à partir de ce nœud : se coucher vaut 0. */
  gain: number;
}

/** Poids de chaque main comptant les mains adverses qu'elle permet. */
export function pairWeights(
  hands: [SolverHands, SolverHands],
  reach: [Float32Array, Float32Array],
  player: Seat,
): Float64Array {
  const other = (1 - player) as Seat;
  let total = 0;
  const byCard = new Float64Array(52);
  const same = new Map<number, number>();
  hands[other].cards.forEach(([a, b], i) => {
    const r = reach[other][i];
    total += r;
    byCard[a] += r;
    byCard[b] += r;
    same.set(a * 52 + b, r);
  });
  return Float64Array.from(hands[player].cards, ([a, b], i) => {
    const pairs = total - byCard[a] - byCard[b] + (same.get(a * 52 + b) ?? 0);
    return reach[player][i] * Math.max(0, pairs);
  });
}

/** Moyenne pondérée, en ignorant les mains sans valeur. NaN si aucune ne compte. */
export function average(values: ArrayLike<number>, weights: ArrayLike<number>): number {
  let sum = 0;
  let total = 0;
  for (let i = 0; i < values.length; i++) {
    if (!(weights[i] > 0) || Number.isNaN(values[i])) continue;
    sum += values[i] * weights[i];
    total += weights[i];
  }
  return total > 0 ? sum / total : NaN;
}

export function summarize(
  spot: Spot,
  decision: Decision,
  hands: [SolverHands, SolverHands],
): { moves: MoveSummary[]; gains: [number, number] } {
  const { player } = decision;
  const weights = pairWeights(hands, spot.reach, player);
  const played = decision.strategy.map((row) => row.map((s, i) => s * weights[i]));
  const total = weights.reduce((a, b) => a + b, 0);
  const moves = decision.moves.map((_, a) => ({
    frequency: total > 0 ? played[a].reduce((x, y) => x + y, 0) / total : 0,
    gain: average(decision.gains[a], played[a]) + spot.put[player],
  }));
  const own = moves.reduce((s, m) => s + (m.frequency > 0 ? m.frequency * m.gain : 0), 0);
  const theirs =
    average(decision.other, pairWeights(hands, spot.reach, (1 - player) as Seat)) +
    spot.put[1 - player];
  return { moves, gains: player === 0 ? [own, theirs] : [theirs, own] };
}

/** Par case de la grille : part de la range présente (0 à 1), et fréquence de chaque action. */
export function cellMix(
  hands: SolverHands,
  reach: Float32Array,
  strategy: Float32Array[],
): { presence: number[]; mix: number[][] } {
  const count = new Array<number>(CELLS).fill(0);
  const presence = new Array<number>(CELLS).fill(0);
  const mix = strategy.map(() => new Array<number>(CELLS).fill(0));
  hands.cards.forEach(([a, b], i) => {
    const cell = cellOfCards(a, b);
    count[cell]++;
    presence[cell] += reach[i];
    strategy.forEach((row, m) => (mix[m][cell] += row[i] * reach[i]));
  });
  return {
    presence: presence.map((p, c) => (count[c] ? p / count[c] : 0)),
    mix: mix.map((row) => row.map((x, c) => (presence[c] > 0 ? x / presence[c] : 0))),
  };
}
