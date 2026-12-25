import type { PreflopSolution, PreflopSpot } from './preflop-solver.ts';
import { CELLS } from './ranges.ts';
import {
  distanceOf,
  keepSome,
  spread,
  type Answer,
  type Format,
  type Gap,
  type Situation,
} from './situation.ts';
import type { SolverMove } from './solver.ts';
import { decodeMove, type TableState } from './table.ts';

/** Fichier de `public/tables/`, tel que l'annonce `index.json`. */
export interface TableFile {
  id: string;
  kind: 'preflop';
  format: Format;
  players: number;
  /** Tapis de départ, en centièmes de grosse blinde. */
  stack: number;
  bytes: number;
}

export interface PreflopTable {
  id: string;
  players: number;
  stack: number;
  /** Argent mort et antes, en plus des blindes. */
  extra: number;
  /** Donnes tirées au sort, ou itérations. */
  rounds: number;
  /** Écart à l'équilibre mesuré, en centièmes de grosse blinde par coup. */
  gap: number | null;
  nodes: PreflopTableNode[];
}
interface PreflopTableNode {
  player: number;
  moves: SolverMove[];
  /** Nœud suivant. `-1` : ligne trop rare pour être gardée. `-2` : plus personne ne parle avant le flop. */
  next: number[];
  /** Fréquence de chaque action, par type de main. */
  play: Float32Array[];
  /** Gain de chaque action depuis cette décision. `NaN` : non chiffré. */
  gains?: Float32Array[] | undefined;
}

const LEVELS = 40;

/** Lit un fichier écrit par `solver/src/ring.rs`. */
export function decodeRing(bytes: Uint8Array): PreflopTable {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (from: number, n: number) =>
    new TextDecoder().decode(bytes.subarray(from, from + n));
  if (text(0, 4) !== 'HST1') throw new Error('Table illisible.');
  let at = 8 + view.getUint32(4, true);
  const header = JSON.parse(text(8, at - 8)) as {
    id: string;
    players: number;
    stack: number;
    deals: number;
  };
  const count = view.getUint32(at, true);
  at += 4;
  const nodes = Array.from({ length: count }, (): PreflopTableNode => {
    const [player, size] = [bytes[at], bytes[at + 1]];
    at += 2;
    const node: PreflopTableNode = { player, moves: [], next: [], play: [] };
    for (let a = 0; a < size; a++, at += 9) {
      node.moves.push(decodeMove(bytes[at], view.getUint32(at + 1, true)));
      node.next.push(view.getInt32(at + 5, true));
    }
    return node;
  });
  for (const node of nodes)
    node.play = node.moves.map(() => {
      at += CELLS;
      return Float32Array.from(bytes.subarray(at - CELLS, at), (x) => x / LEVELS);
    });
  const { id, players, stack, deals } = header;
  const extra = /^(mtt|ko|pko)-/.test(id) ? 100 : 0;
  return { id, players, stack, extra, rounds: deals, gap: null, nodes };
}

/** Le coup entier à deux, déjà résolu, sous la même forme. Le bouton est la place 0. */
export function fromDuel(spot: PreflopSpot, solution: PreflopSolution): PreflopTable {
  return {
    id: spot.id,
    players: 2,
    stack: spot.stack,
    extra: 0,
    rounds: solution.rounds,
    gap: solution.gap[1],
    nodes: solution.nodes.map((n) => ({
      player: n.player ?? 0,
      moves: (n.moves ?? []).map(({ type, to }) => (type === 'bet' ? { type, to } : { type })),
      next: (n.moves ?? []).map((m) => (solution.nodes[m.child].kind === 'action' ? m.child : -2)),
      // Arrondies au millième une à une, les fréquences d'une main ne font pas toujours 1 000.
      play: (n.moves ?? []).map((m) =>
        Float32Array.from(m.play, (x, c) => x / n.moves!.reduce((sum, o) => sum + o.play[c], 0)),
      ),
      gains: n.moves?.map((m) =>
        Float32Array.from(m.gain, (g) => (g === null ? NaN : g + n.put[n.player!])),
      ),
    })),
  };
}

/** Place dans la table de neuf : à moins de joueurs, les premières positions se sont couchées. */
const seatIn = (table: PreflopTable, seat: number, s: Situation): number => {
  const players = s.setup.stacks.length;
  const after = (seat - s.setup.button + players) % players;
  if (table.players <= 3) return after;
  return after <= 2 ? table.players - 3 + after : table.players - 3 - (players - after);
};

/**
 * Tapis effectif, en centièmes de grosse blinde. Avant le flop : ce que la place qui parle peut perdre au
 * plus. Après : le plus que deux joueurs encore là peuvent se prendre, qui que ce soit qui parle, car les
 * ranges du coup viennent d'une seule table.
 */
export function effectiveStack(s: Situation, states: readonly TableState[]): number {
  const last = states[states.length - 1];
  const state = states.find((x) => x.street > 0) ?? last;
  const alive = s.setup.stacks.filter((_, i) => !state.seats[i].folded).sort((a, b) => b - a);
  const most =
    last.street > 0 || last.phase !== 'mises'
      ? alive[1]
      : Math.min(
          s.setup.stacks[last.toAct],
          Math.max(...s.setup.stacks.filter((_, i) => i !== last.toAct && !last.seats[i].folded)),
        );
  return most / (s.setup.big / 100);
}

/** Du simple au double : au-delà, un autre tapis donne une autre stratégie. */
const STACK_LIMIT = Math.log(2) + 1e-9;
/** Prélèvement des tables de cash : `configs` dans solver/src/bin/tables.rs. */
const TABLE_RAKE = 0.05;
/** Tables apprises avec des prix ou des primes. */
const PRIZED = /^(sng|ko|pko)-/;

/** Table la plus proche : même format, assez de joueurs, puis tapis. */
export function nearestTable(
  files: readonly TableFile[],
  s: Situation,
  stack: number,
): TableFile | undefined {
  const players = s.setup.stacks.length;
  const far = (f: TableFile) => Math.abs(Math.log(stack / f.stack));
  const fits = (f: TableFile) =>
    f.kind === 'preflop' && (f.players === players || (f.players === 9 && players > 2));
  const near = (list: TableFile[]) =>
    list.filter((f) => far(f) <= STACK_LIMIT).sort((a, b) => far(a) - far(b))[0];
  const own = files.filter((f) => fits(f) && (f.players === 2 || f.format === s.format));
  // Un tournoi à élimination directe, sans prix par place, se joue comme un tournoi ordinaire.
  return near(own.length ? own : files.filter((f) => fits(f) && f.format === 'mtt'));
}

export interface Walk {
  /** Part de chaque type de main encore présente, par place. */
  ranges: Float32Array[];
  /** Décision atteinte dans la table. `null` : la ligne en sort. */
  node: PreflopTableNode | null;
  /** Actions suivies dans la table. */
  known: number;
  gaps: Gap[];
  /** Mise en cours dans la table, pour ramener ses montants à ceux du coup. */
  current: number;
}

/** Au-delà d'un rapport de un à deux entre deux montants, la table ne parle plus de ce coup. */
const TOO_FAR = 1;

/** Suit les actions d'avant le flop dans une table. */
export function walk(table: PreflopTable, s: Situation, states: readonly TableState[]): Walk {
  const { setup } = s;
  const players = setup.stacks.length;
  const unit = setup.big / 100;
  const extra = (setup.bigAnte + setup.dead + setup.ante * players) / unit;
  const small = setup.small / unit;
  const out: Walk = {
    ranges: setup.stacks.map(() => new Float32Array(CELLS).fill(1)),
    node: table.nodes[0],
    known: 0,
    gaps: [
      { kind: 'tapis', from: Math.round(effectiveStack(s, states)), to: table.stack },
      { kind: 'ante', from: 100 + small + extra, to: 150 + table.extra },
      { kind: 'places', from: players, to: table.players },
      {
        kind: 'prelevement',
        from: setup.rake.cap > 0 ? Math.round(setup.rake.rate * 1000) / 10 : 0,
        to: table.id.startsWith('cash') ? TABLE_RAKE * 100 : 0,
      },
      // Les prix ne se comparent pas en un nombre : on signale seulement qu'ils comptent, ici ou là.
      { kind: 'prix', from: Number(s.prizes !== null || PRIZED.test(table.id)), to: 0 },
    ],
    current: 100,
  };
  const step = (move: SolverMove | null): boolean => {
    const node = out.node;
    if (!node) return false;
    let best = -1;
    if (move?.type === 'bet') {
      // Un tapis court se lit au montant le plus proche, pas comme le tapis entier de la table.
      const far = (m: SolverMove) =>
        m.type === 'bet' ? Math.abs(Math.log(m.to / (move.to / unit))) : Infinity;
      best = node.moves.reduce(
        (b, m, i) => (far(m) < (b < 0 ? Infinity : far(node.moves[b])) ? i : b),
        -1,
      );
      const found = node.moves[best];
      if (found?.type === 'bet') {
        const gap: Gap = { kind: 'mise', from: Math.round(move.to / unit), to: found.to };
        if (distanceOf([gap]).value > TOO_FAR) best = -1;
        else out.gaps.push(gap);
      }
      if (best >= 0 && found?.type === 'bet') out.current = found.to;
    } else {
      const find = (type: string) => node.moves.findIndex((m) => m.type === type);
      best = find(move?.type ?? 'fold');
      // Petite blinde égale à la grosse : sa parole vaut un appel dans la table.
      if (best < 0 && move?.type === 'check') best = find('call');
    }
    if (best < 0) {
      out.node = null;
      return false;
    }
    const seat = setup.stacks.findIndex((_, i) => seatIn(table, i, s) === node.player);
    if (seat >= 0) {
      const range = out.ranges[seat];
      out.ranges[seat] = keepSome(
        range,
        range.map((w, c) => w * node.play[best][c]),
        out.gaps,
      );
    }
    out.node = table.nodes[node.next[best]] ?? null;
    return true;
  };
  // Un straddle change la place qui parle la dernière : aucune table ne le connaît.
  if (setup.straddles.some((x) => x > 0)) return { ...out, node: null };
  for (let i = players; i < table.players; i++) step(null);
  for (const [k, act] of s.acts.entries()) {
    const state = states[k];
    if (state.street > 0 || !out.node) break;
    if (seatIn(table, state.toAct, s) !== out.node.player) {
      out.node = null;
      break;
    }
    // Miser plus que ce que chaque adversaire peut suivre ne change rien au coup.
    const most = Math.max(
      ...state.seats.map((x, i) => (i === state.toAct || x.folded ? 0 : x.stack + x.bet)),
    );
    const read = act.type === 'bet' ? { ...act, to: Math.min(act.to, most) } : act;
    if (step(read)) out.known = k + 1;
  }
  return out;
}

/** Réponse de la table à la décision atteinte, avec des montants jouables dans ce coup. */
export function answerFromTable(
  table: PreflopTable,
  s: Situation,
  state: TableState,
  { node, ranges, gaps, current }: Walk,
): Answer | null {
  if (!node || seatIn(table, state.toAct, s) !== node.player) return null;
  const { legal } = state;
  const scale = s.setup.big / 100;
  const moves: SolverMove[] = [];
  const play: Float32Array[] = [];
  const gains: Float32Array[] = [];
  for (const [a, m] of node.moves.entries()) {
    let move: SolverMove = m;
    if (m.type === 'bet') {
      // Tout le monde est à tapis ou presque : relancer n'est plus permis, suivre revient au même.
      if (!legal.raise) move = { type: 'call' };
      else {
        const [low, high] = legal.raise;
        const to = Math.round(state.raises > 0 ? (m.to / current) * state.current : m.to * scale);
        move = { type: 'bet', to: m.to >= table.stack ? high : Math.min(high, Math.max(low, to)) };
      }
    }
    if (move.type === 'check' && !legal.check) return null;
    if (legal.check && move.type !== 'bet') move = { type: 'check' };
    const same = moves.findIndex(
      (x) => x.type === move.type && (x.type !== 'bet' || x.to === (move as { to: number }).to),
    );
    if (same >= 0) play[same] = play[same].map((x, c) => x + node.play[a][c]);
    else {
      moves.push(move);
      play.push(node.play[a]);
      if (node.gains) gains.push(node.gains[a]);
    }
  }
  const range = spread(ranges[state.toAct]);
  return {
    seat: state.toAct,
    moves,
    play: play.map(spread),
    range,
    gains: node.gains ? gains.map(spread) : null,
    label: 'approximation',
    method: table.players === 2 ? 'duel-preflop' : 'table-preflop',
    gap: table.gap === null ? null : { value: table.gap, of: 'coup' },
    iterations: table.rounds,
    abstraction: {
      hands: CELLS,
      bets: [],
      sample: null,
      depth: table.players === 2 ? 'fin' : 'rue',
    },
    distance: distanceOf(gaps),
    deadCards: table.players > 2,
  };
}
