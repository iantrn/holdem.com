import type { Card } from '../domain/cards.ts';
import { CELL_OF, comboIndex, COMBOS, PAIRS, type Gap } from './situation.ts';
import type { Seat, SolverMove } from './solver.ts';
import { decodeMove, sameMove } from './table.ts';

/** Ce que `index.json` dit d'une situation de flop résolue d'avance. */
export interface FlopSpot {
  id: string;
  pot: number;
  /** Tapis effectif au flop. */
  stack: number;
  /** Dernier relanceur avant le flop : 0 hors de position, 1 en position. `null` : pot sans relance. */
  leader: Seat | null;
  /** Ranges des deux joueurs, en pour cent par type de main. */
  ranges: [number[], number[]];
  sample: [number, number];
  iterations: number;
  /** Écart moyen à l'équilibre du jeu réduit, en part du pot. */
  gap: number;
  /** Fichiers, avec les flops de chacun sous leur forme unique. */
  packs: { file: string; keys: string; bytes: number }[];
}

/** Un flop résolu, avec ses décisions. */
export interface FlopTable {
  nodes: { path: number[]; player: Seat; moves: SolverMove[] }[];
  /**
   * Fréquence de chaque action, par paire de cartes, dans les couleurs demandées. `NaN` : main hors de la
   * range de cette table.
   */
  play: (node: number) => Float32Array[];
}

const STEPS = 20;
const ABSENT = 255;
/** Même forme que `canonical` dans solver/src/deal.rs : le plus petit flop, toutes couleurs échangées. */
export function canonicalFlop(flop: readonly Card[]): { flop: Card[]; suits: number[] } {
  let best: { flop: Card[]; suits: number[] } = { flop: [52, 52, 52], suits: [0, 1, 2, 3] };
  const less = (a: Card[], b: Card[]) => {
    const i = a.findIndex((x, k) => x !== b[k]);
    return i >= 0 && a[i] < b[i];
  };
  const four = [0, 1, 2, 3];
  for (const a of four)
    for (const b of four)
      for (const c of four) {
        if (a === b || a === c || b === c) continue;
        const suits = [a, b, c, 6 - a - b - c];
        const cards = flop.map((x) => (x & ~3) | suits[x & 3]).sort((x, y) => x - y);
        if (less(cards, best.flop)) best = { flop: cards, suits };
      }
  return best;
}

/** Nom d'un flop dans l'index : ses trois cartes sur deux chiffres. */
export const flopKey = (flop: readonly Card[]): string =>
  flop.map((c) => String(c).padStart(2, '0')).join('');

/** Lit un flop dans un fichier écrit par `tables flop`. */
export function decodeFlop(bytes: Uint8Array, flop: readonly Card[]): FlopTable {
  const text = (from: number, n: number) =>
    new TextDecoder().decode(bytes.subarray(from, from + n));
  if (text(0, 4) !== 'HSF1') throw new Error('Table illisible.');
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true);
  const header = JSON.parse(text(8, size)) as {
    flops: Card[][];
    nodes: { path: number[]; player: Seat; moves: [number, number][] }[];
  };
  const { flop: wanted, suits } = canonicalFlop(flop);
  const rank = header.flops.findIndex((f) => f.every((c, i) => c === wanted[i]));
  if (rank < 0) throw new Error('Ce flop manque dans la table.');
  const rows = header.nodes.map((n) => n.moves.length - 1);
  const each = rows.reduce((a, b) => a + b, 0) * COMBOS;
  const place = PAIRS.map(([a, b]) => comboIndex((a & ~3) | suits[a & 3], (b & ~3) | suits[b & 3]));
  return {
    nodes: header.nodes.map((n) => ({ ...n, moves: n.moves.map(([k, to]) => decodeMove(k, to)) })),
    play: (node) => {
      const from = 8 + size + rank * each + rows.slice(0, node).reduce((a, b) => a + b, 0) * COMBOS;
      const last = new Float32Array(COMBOS).fill(1);
      const out = Array.from({ length: rows[node] }, (_, a) =>
        Float32Array.from(place, (p, i) => {
          const byte = bytes[from + a * COMBOS + p];
          const x = byte === ABSENT ? NaN : byte / STEPS;
          // L'arrondi ferait parfois passer le reste juste sous zéro. NaN reste NaN.
          last[i] = Math.max(0, last[i] - x);
          return x;
        }),
      );
      return [...out, last];
    },
  };
}

/** Range après une action. Une main absente de la table suit la moyenne des autres. */
export function narrowBy(range: Float32Array, row: Float32Array): Float32Array {
  let [sum, total] = [0, 0];
  row.forEach((x, i) => {
    if (Number.isNaN(x)) return;
    sum += x * range[i];
    total += range[i];
  });
  const mean = total > 0 ? sum / total : 0;
  return range.map((w, i) => w * (Number.isNaN(row[i]) ? mean : row[i]));
}

/**
 * Part des mains qui changent entre deux ranges : 0, les mêmes ; 1, aucune en commun. Les mains que les cartes
 * du tableau rendent impossibles ne comptent d'aucun côté.
 */
export function rangeGap(
  range: Float32Array,
  cells: readonly number[],
  board: readonly Card[] = [],
): number {
  const own = new Array<number>(169).fill(0);
  const theirs = new Array<number>(169).fill(0);
  range.forEach((w, i) => {
    if (PAIRS[i].some((c) => board.includes(c))) return;
    own[CELL_OF[i]] += w;
    theirs[CELL_OF[i]] += cells[CELL_OF[i]];
  });
  const sum = (x: number[]) => x.reduce((a, b) => a + b, 0) || 1;
  const [a, b] = [sum(own), sum(theirs)];
  return own.reduce((s, x, c) => s + Math.abs(x / a - theirs[c] / b), 0) / 2;
}

/** Au-delà, la situation résolue d'avance ne ressemble plus assez à celle qui est posée. */
export const FLOP_LIMITS = { depth: 0.35, ranges: 0.35, bet: 0.4 };

/** Situation la plus proche : même dernier relanceur, profondeur et ranges voisines. */
export function nearestFlop(
  spots: readonly FlopSpot[],
  x: {
    pot: number;
    stack: number;
    leader: Seat | null;
    ranges: [Float32Array, Float32Array];
    board: readonly Card[];
  },
): { spot: FlopSpot; gaps: Gap[] } | null {
  const spr = x.stack / x.pot;
  const list = spots
    .filter((s) => s.leader === x.leader)
    .map((spot) => {
      const theirs = spot.stack / spot.pot;
      const ranges = Math.max(...[0, 1].map((p) => rangeGap(x.ranges[p], spot.ranges[p], x.board)));
      return { spot, depth: Math.abs(Math.log(spr / theirs)), ranges, theirs };
    })
    .filter((s) => s.depth <= FLOP_LIMITS.depth && s.ranges <= FLOP_LIMITS.ranges)
    .sort((a, b) => a.depth + a.ranges - b.depth - b.ranges);
  if (!list.length) return null;
  const { spot, ranges, theirs } = list[0];
  const round = (v: number) => Math.round(v * 100) / 100;
  return {
    spot,
    gaps: [
      { kind: 'profondeur', from: round(spr), to: round(theirs) },
      { kind: 'ranges', from: 1, to: round(1 + ranges) },
    ],
  };
}

/** Suit les actions d'un flop dans la table. Les montants se comparent en part du pot. */
export function followFlop(
  table: FlopTable,
  spot: FlopSpot,
  pot: number,
  acts: readonly SolverMove[],
): { node: number | null; gaps: Gap[]; path: { node: number; move: number }[] } {
  const gaps: Gap[] = [];
  const path: { node: number; move: number }[] = [];
  let ranks: number[] = [];
  const at = () => table.nodes.findIndex((n) => n.path.join() === ranks.join());
  let node = at();
  for (const act of acts) {
    if (node < 0) break;
    const { moves } = table.nodes[node];
    const far = (m: SolverMove) =>
      m.type === 'bet' && act.type === 'bet'
        ? Math.abs(Math.log(m.to / spot.pot / (act.to / pot)))
        : sameMove(m, act)
          ? 0
          : Infinity;
    const move = moves.reduce((b, m, i) => (far(m) < far(moves[b]) ? i : b), 0);
    if (far(moves[move]) > FLOP_LIMITS.bet) return { node: null, gaps, path };
    const chosen = moves[move];
    if (act.type === 'bet' && chosen.type === 'bet')
      gaps.push({
        kind: 'part',
        from: Math.round((act.to / pot) * 100),
        to: Math.round((chosen.to / spot.pot) * 100),
      });
    path.push({ node, move });
    ranks = [...ranks, move];
    node = at();
  }
  return { node: node < 0 ? null : node, gaps, path };
}
