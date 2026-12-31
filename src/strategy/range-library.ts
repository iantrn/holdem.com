import { CELLS, cellCombos } from './ranges.ts';
import type { Format } from './situation.ts';
import type { SolverMove } from './solver.ts';
import { decodeMove, MAX_SEATS, sameMove, type TableSetup } from './table.ts';

/** Ce que `public/tables/ranges/index.json` dit d'une table, écrit par `solver/src/library.rs`. */
export interface RangeTable {
  id: string;
  format: Format;
  players: number;
  /** Tapis de chacun, en centièmes de grosse blinde. */
  stack: number;
  /** Prime sur chaque tête, en centièmes de grosse blinde. Absente : format sans prime. */
  prize?: number;
  /** Premier nœud de chaque morceau : celui d'avant toute relance, puis un par premier relanceur. */
  starts: number[];
  nodes: number;
  /** Ce que gagnerait la pire place en répondant parfaitement aux autres, en grosses blindes par main :
   * milieu de `between`, son encadrement d'après deux lots de flops qui n'ont pas servi au calcul. */
  gap: number;
  between: [number, number];
  /** Écart moyen de fréquence entre deux calculs sur des flops différents, en part de 1. */
  drift: number;
  /** Plus grande fréquence où des as arrivés à une décision se couchent. */
  aces: number;
  widens: boolean;
  /** Part de mains jouées par chaque place, tout le monde couché avant elle. */
  opens: number[];
  /** Gain moyen de chaque place, en grosses blindes. */
  values: number[];
  /** Lignes mesurées sur de vrais flops, et nombre de flops. */
  lines: number;
  flops: number;
  /** Poids de chaque morceau, en octets. */
  bytes: number[];
}
export interface RangeIndex {
  version: string;
  tables: RangeTable[];
}

/** Une décision de la bibliothèque. */
export interface RangeNode {
  seat: number;
  /** Probabilité que le coup passe par ici. */
  odds: number;
  /** Écart entre deux calculs, puis part des coups qui finissent sur un flop à la valeur estimée. */
  drift: number;
  guessed: number;
  moves: SolverMove[];
  /** Nœud qui suit chaque action. */
  next: number[];
  /** Fréquence de chaque action par type de main. */
  play: Float32Array[];
  /** Gain de chaque action par rapport à l'abandon, en grosses blindes. `NaN` : inconnu. */
  gains: Float32Array[];
}
/** Après l'action, plus personne ne parle avant le flop ; ou la ligne est trop rare pour être gardée. */
export const [DONE, RARE] = [-2, -1];

/** Seuils fixés avant le calcul : docs/nuit/RANGES.md. */
export const QUALITY = {
  gap: 0.02,
  drift: 0.03,
  nodeDrift: 0.08,
  aces: 0.01,
  guessed: 0.3,
  odds: 1e-5,
};

const LEVELS = 200;
/** Un morceau de table. Ses décisions se lisent une à une : il peut en contenir des milliers. */
export interface RangePart {
  count: number;
  node: (rank: number) => RangeNode;
}
/** Lit un morceau écrit par `chunk` dans solver/src/library.rs. */
export function decodeRanges(bytes: Uint8Array): RangePart {
  if (new TextDecoder().decode(bytes.subarray(0, 4)) !== 'HRL1')
    throw new Error('Table illisible.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(4, true);
  const heads: number[] = [];
  let at = 8;
  for (let i = 0; i < count; i++) {
    heads.push(at);
    at += 8 + 9 * bytes[at + 1];
  }
  const typeOf = (head: number, a: number) => bytes[head + 8 + 9 * a];
  const bodies = heads.map((head) => {
    const from = at;
    for (let a = 0; a < bytes[head + 1]; a++) at += typeOf(head, a) === 0 ? CELLS : 3 * CELLS;
    return from;
  });
  if (at !== bytes.length) throw new Error('Table incomplète.');
  const row = (read: (cell: number) => number) =>
    Float32Array.from({ length: CELLS }, (_, c) => read(c));
  return {
    count,
    node: (rank) => {
      const head = heads[rank];
      const [seat, size, drift, guessed] = bytes.subarray(head, head + 4);
      const ranks = Array.from({ length: size }, (_, a) => a);
      const moves = ranks.map((a) =>
        decodeMove(typeOf(head, a), view.getUint32(head + 9 + 9 * a, true)),
      );
      const play = ranks.map((a) => row((c) => bytes[bodies[rank] + a * CELLS + c] / LEVELS));
      let from = bodies[rank] + size * CELLS;
      const gains = moves.map((m) => {
        if (m.type === 'fold') return new Float32Array(CELLS);
        const low = from;
        from += 2 * CELLS;
        return row((c) => {
          const x = ((bytes[low + c] | (bytes[low + CELLS + c] << 8)) << 16) >> 16;
          return x === -32768 ? NaN : x / 100;
        });
      });
      return {
        seat,
        odds: view.getFloat32(head + 4, true),
        drift: drift / 100,
        guessed: guessed / 100,
        moves,
        next: ranks.map((a) => view.getInt32(head + 13 + 9 * a, true)),
        play,
        gains,
      };
    },
  };
}

/** Table qui répond à un format, un nombre de joueurs et un tapis. */
export interface RangeSource {
  table: RangeTable;
  players: number;
  /** Places en trop dans la table : elles se couchent d'abord. */
  skip: number;
}

/** Sans prix ni prime, une table plus petite est celle de neuf dont les premiers se sont couchés. */
const nested = (format: Format) => format === 'cash' || format === 'mtt';

/** Tables qui servent ce format à ce nombre de joueurs, une par tapis, du plus court au plus profond. */
export function rangeSources(index: RangeIndex, format: Format, players: number): RangeSource[] {
  // À deux, un sit and go n'a plus qu'une place à gagner : chaque jeton compte autant, comme en spin.
  const [kind, base] =
    format === 'sng' && players === 2
      ? (['spin', 2] as const)
      : [format, nested(format) && players > 2 ? MAX_SEATS : players];
  return index.tables
    .filter((t) => t.format === kind && t.players === base)
    .map((table) => ({ table, players, skip: base - players }))
    .sort((a, b) => a.table.stack - b.table.stack);
}
export const rangePlayers = (index: RangeIndex, format: Format): number[] =>
  Array.from({ length: MAX_SEATS - 1 }, (_, i) => i + 2).filter(
    (n) => rangeSources(index, format, n).length > 0,
  );

export interface RangeStep {
  id: number;
  node: RangeNode;
  /** Range de la place qui parle, à son arrivée. */
  range: Float32Array;
}
export interface RangeWalk {
  /** Décisions traversées, puis celle qui attend. */
  steps: RangeStep[];
  /** Actions suivies : moins que demandé si la ligne s'arrête avant. */
  acts: SolverMove[];
  /** Ce qui arrête la ligne : une décision à lire, la fin des enchères, ou une suite non gardée. */
  end: 'decision' | 'fini' | 'rare';
  /** Range de chaque place à la fin de la ligne. `null` : couchée. */
  ranges: (Float32Array | null)[];
}

/** Suit une ligne. `read` donne un nœud, et charge le morceau qui le contient s'il le faut. */
export async function walkRanges(
  { table, players, skip }: RangeSource,
  acts: readonly SolverMove[],
  read: (table: RangeTable, id: number) => Promise<RangeNode>,
): Promise<RangeWalk> {
  const ranges: (Float32Array | null)[] = Array.from({ length: players }, () =>
    new Float32Array(CELLS).fill(1),
  );
  let id = 0;
  for (let i = 0; i < skip; i++) id = (await read(table, id)).next[0];
  const steps: RangeStep[] = [];
  const played: SolverMove[] = [];
  const stop = (end: RangeWalk['end']): RangeWalk => ({ steps, acts: played, end, ranges });
  for (let k = 0; ; k++) {
    if (id === RARE) return stop('rare');
    if (id === DONE) return stop('fini');
    const found = await read(table, id);
    const node = { ...found, seat: found.seat - skip };
    const range = ranges[node.seat]!;
    steps.push({ id, node, range });
    const move = k < acts.length ? node.moves.findIndex((m) => sameMove(m, acts[k])) : -1;
    if (move < 0) return stop('decision');
    played.push(node.moves[move]);
    ranges[node.seat] =
      node.moves[move].type === 'fold' ? null : range.map((w, c) => w * node.play[move][c]);
    id = node.next[move];
  }
}

/** Mises d'une ligne d'avant le flop, place par place. */
export interface LineState {
  bets: number[];
  folded: boolean[];
  /** Mise la plus haute, et pot, antes comprises. */
  current: number;
  pot: number;
  /** Ce que chacun peut encore engager. */
  left: number[];
}
export function lineState(
  { button, stacks, small, big, ante, bigAnte }: TableSetup,
  steps: readonly RangeStep[],
  acts: readonly SolverMove[],
): LineState {
  const n = stacks.length;
  // À deux, le bouton est la petite blinde.
  const blind = (button + (n === 2 ? 1 : 2)) % n;
  const poster = n === 2 ? button : (button + 1) % n;
  const antes = stacks.map((_, i) => ante + (i === blind ? bigAnte : 0));
  const bets = stacks.map((_, i) => (i === blind ? big : i === poster ? small : 0));
  const folded = stacks.map(() => false);
  acts.forEach((m, k) => {
    const { seat } = steps[k].node;
    if (m.type === 'fold') folded[seat] = true;
    else if (m.type === 'bet') bets[seat] = m.to;
    else bets[seat] = Math.min(Math.max(...bets), stacks[seat] - antes[seat]);
  });
  const total = (list: number[]) => list.reduce((a, b) => a + b, 0);
  return {
    bets,
    folded,
    current: Math.max(...bets),
    pot: total(antes) + total(bets),
    left: stacks.map((s, i) => s - antes[i] - bets[i]),
  };
}

export interface MoveTotal {
  /** Part des mains d'arrivée qui jouent ainsi. */
  share: number;
  combos: number;
  /** Gain moyen de ces mains avec cette action, par rapport à l'abandon. */
  gain: number;
}
const sum = (f: (cell: number) => number) => {
  let total = 0;
  for (let c = 0; c < CELLS; c++) total += f(c);
  return total;
};
export const combosOf = (range: ArrayLike<number>): number => sum((c) => range[c] * cellCombos(c));

/** Fréquence et combinaisons de chaque action, toutes mains d'arrivée confondues. */
export function moveTotals({ node, range }: RangeStep): MoveTotal[] {
  const all = combosOf(range);
  return node.moves.map((_, a) => {
    const weight = (c: number) => range[c] * cellCombos(c) * node.play[a][c];
    const combos = sum(weight);
    const gain = sum((c) => (weight(c) > 0 ? weight(c) * node.gains[a][c] : 0)) / combos;
    return { share: all > 0 ? combos / all : 0, combos, gain };
  });
}

/** Gain moyen d'une main avec la stratégie de ce nœud. */
export const cellGain = (node: RangeNode, cell: number): number =>
  node.moves.reduce(
    (s, _, a) => s + (node.play[a][cell] > 0 ? node.play[a][cell] * node.gains[a][cell] : 0),
    0,
  );

export type Doubt = 'instable' | 'estimee' | 'rare' | 'exploitable' | 'as' | 'ouvertures';
/** Critères qu'une table ne respecte pas. */
export const tableDoubts = (t: RangeTable): Doubt[] => [
  ...(t.gap > QUALITY.gap ? (['exploitable'] as const) : []),
  ...(t.drift > QUALITY.drift ? (['instable'] as const) : []),
  ...(t.aces > QUALITY.aces ? (['as'] as const) : []),
  ...(t.widens ? [] : (['ouvertures'] as const)),
];
/** Critères qu'une décision ne respecte pas. */
export const nodeDoubts = (n: RangeNode): Doubt[] => [
  ...(n.odds < QUALITY.odds ? (['rare'] as const) : []),
  ...(n.drift > QUALITY.nodeDrift ? (['instable'] as const) : []),
  ...(n.guessed > QUALITY.guessed ? (['estimee'] as const) : []),
];
