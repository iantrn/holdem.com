import { COMBOS, comboIndex, PAIRS } from '../../strategy/situation.ts';
import type { Problem, Seat, Sizing, SolverMove } from '../../strategy/solver.ts';
import { postflopOrder, sameMove } from '../../strategy/table.ts';
import { estimate, SolverSession } from '../solver-session.ts';
import { readStreet, type StreetSolution } from '../street.ts';
import { FLOP, READING, type Pace } from './pace.ts';
import {
  forcedCheck,
  playable,
  top,
  withoutForcedCheck,
  type Facts,
  type Stage,
  type Street,
  type Tools,
} from './stage.ts';

/** Écart, en part du pot, sous lequel un calcul complet est dit résolu. */
const SOLVED = 0.01;
/** Écart visé : au-delà, l'écran ne montrerait pas de différence. */
const FINE = 0.001;

/** Les deux joueurs d'une rue, hors de position d'abord. */
export interface Pair {
  order: [number, number];
  ranges: [Float32Array, Float32Array];
  /** Dernier à avoir misé dans la rue d'avant. */
  leader: Seat | null;
  /** Le plus petit des deux tapis. */
  stack: number;
}
export function pairOf({ s, states, from, start, ranges }: Street): Pair {
  const { button, stacks } = s.setup;
  const order = postflopOrder([...ranges.keys()], button, stacks.length) as [number, number];
  let leader = -1;
  for (let k = 0; k < from; k++)
    if (states[k].street === start.street - 1 && s.acts[k].type === 'bet')
      leader = order.indexOf(states[k].toAct);
  return {
    order,
    ranges: [ranges.get(order[0])!, ranges.get(order[1])!],
    leader: leader < 0 ? null : (leader as Seat),
    stack: Math.min(...order.map((i) => start.seats[i].stack)),
  };
}

/** Résout en direct une rue à deux et ce qui la suit. */
export async function solveDuel(
  { team, now, breathe }: Tools,
  pace: Pace,
  { s, start, acts, board, deadline }: Street,
  { order, ranges, leader, stack }: Pair,
): Promise<Stage> {
  const street = board.length - 3;
  // Le joueur hors de position peut avoir misé dans le relanceur : son arbre doit le permettre.
  const donk = street > 0 || acts[0]?.type === 'bet';
  const base: Problem = {
    board,
    ranges: [toCombos(ranges[0]), toCombos(ranges[1])],
    pot: start.pot,
    stack,
    sizes: [FLOP, FLOP],
    // Toujours une relance de plus que celles déjà faites.
    maxRaises: Math.max(street ? 3 : 2, acts.filter((x) => x.type === 'bet').length + 1),
    donk,
    leader,
    rake: { rate: s.setup.rake.rate, cap: s.setup.rake.cap },
    sample: null,
    locks: [],
    wide: street > 0,
    allInFrom: 0.67,
    duel: s.prizes
      ? {
          setup: s.setup,
          prizes: s.prizes,
          stacks: start.seats.map((x) => x.stack),
          seats: order,
        }
      : undefined,
  };
  const fit = (sizes: Sizing, more: Partial<Problem> = {}) =>
    withRealBets({ ...base, ...more, sizes: [sizes, sizes] }, acts);
  const { problem, depth } = await pace.choose(fit, street, deadline);
  const opened = now();
  const crew = street === 2 ? [team[0]] : team;
  const { megabytes } = await estimate(crew[0], problem);
  const session = await SolverSession.open(problem, crew);
  const begun = now();
  const progress = await session.solveBy(deadline - READING, FINE, now, breathe);
  const each = (now() - begun) / (progress.iterations + 3);
  // Mesuré sur les calculs partagés seulement : une rivière ne dit rien du travail en équipe.
  if (street < 2 && begun > opened) pace.learn(problem, megabytes, each);
  const solved = await readStreet(session, problem);
  const complete = depth === 'fin' && !problem.sample;
  const label = complete && progress.gap <= SOLVED ? 'resolu' : 'approximation';
  return duelStage(solved, order, stack, {
    label,
    method: 'duel',
    gap: { value: progress.gap, of: 'pot' },
    iterations: progress.iterations,
    abstraction: {
      hands: COMBOS,
      bets: problem.sizes[0][street].bets,
      sample: problem.sample,
      depth,
    },
    distance: null,
    deadCards: false,
  });
}

/** Range sous la forme du solveur. Une main cent fois plus rare que les autres n'y pèse rien : elle sort. */
function toCombos(range: Float32Array): Problem['ranges'][0] {
  const most = top(range);
  const kept = PAIRS.flatMap((_, i) => (range[i] > most * 0.01 ? [i] : []));
  return {
    a: Uint8Array.from(kept, (i) => PAIRS[i][0]),
    b: Uint8Array.from(kept, (i) => PAIRS[i][1]),
    weight: Float64Array.from(kept, (i) => range[i] / most),
  };
}

/**
 * Remplace, sur la rue jouée, la taille la plus proche par celle qui a vraiment été misée : l'arbre garde
 * sa taille et contient le coup réel.
 */
export function withRealBets(p: Problem, acts: readonly SolverMove[]): Problem {
  const street = p.board.length - 3;
  const put = [0, 0];
  /** Tailles déjà remplacées, à garder si le même joueur relance encore : mises, puis relances. */
  const real = [0, 1].map(() => ({ bets: new Set<number>(), raises: new Set<number>() }));
  const sizes = p.sizes.map((s) => s.map((x) => ({ ...x }))) as [Sizing, Sizing];
  let player = 0;
  let { allInFrom } = p;
  for (const act of acts) {
    const facing = Math.max(...put);
    const call = facing - put[player];
    if (act.type === 'bet' && act.to < p.stack) {
      const size = (act.to - facing) / (p.pot + put[0] + put[1] + call);
      const own = sizes[player as Seat][street];
      const kind = call > 0 || facing > 0 ? 'raises' : 'bets';
      const list = own[kind];
      const done = real[player][kind];
      const far = (x: number) => (done.has(x) ? Infinity : Math.abs(Math.log(x / size)));
      const near = list.reduce((b, x, i) => (far(x) < far(list[b]) ? i : b), 0);
      const free = list.length > 0 && far(list[near]) < Infinity;
      const next = done.has(size)
        ? list
        : free
          ? list.map((x, i) => (i === near ? size : x))
          : [...list, size];
      done.add(size);
      own[kind] = next;
      // Une mise presque à tapis doit rester une mise.
      allInFrom = Math.max(allInFrom ?? 0, Math.min(1, act.to / p.stack + 0.001));
      put[player] = act.to;
    } else if (act.type === 'bet') {
      sizes[player as Seat][street].allIn = true;
      put[player] = p.stack;
    } else if (act.type === 'call') put[player] = facing;
    player = 1 - player;
  }
  return { ...p, sizes, allInFrom };
}

/** Lecture d'une rue résolue à deux, dans les places et les mains de la table. */
function duelStage(
  solved: StreetSolution,
  order: [number, number],
  stack: number,
  facts: Facts,
): Stage {
  const { spots, hands } = solved;
  const silent = spots['']?.decision?.player === 1;
  const follow = (whole: readonly SolverMove[]): string | null => {
    const ranks: number[] = [];
    const line = withoutForcedCheck(whole, silent);
    if (!line) return null;
    for (const act of line) {
      const { decision } = spots[ranks.join('.')] ?? {};
      const wanted = act.type === 'bet' && act.to >= stack ? { ...act, to: stack } : act;
      const moves = decision?.moves ?? [];
      // Un arrondi d'un centième de grosse blinde ne change pas de ligne. La mise exacte passe d'abord :
      // deux tailles de l'arbre peuvent n'avoir que cet écart.
      const near = (m: SolverMove) =>
        m.type === 'bet' && wanted.type === 'bet' && Math.abs(m.to - wanted.to) <= 1;
      const exact = moves.findIndex((m) => sameMove(m, wanted));
      const a = exact < 0 ? moves.findIndex(near) : exact;
      if (a < 0) return null;
      ranks.push(a);
    }
    return ranks.join('.');
  };
  const place = [0, 1].map((p) => hands[p].cards.map(([a, b]) => comboIndex(a, b)));
  const wide = (row: Float32Array, p: number, blank: number, shift = 0) => {
    const out = new Float32Array(COMBOS).fill(blank);
    row.forEach((x, i) => (out[place[p][i]] = x + shift));
    return out;
  };
  return {
    valued: true,
    gaps: () => [],
    after: (line) => {
      const key = follow(line);
      const spot = key === null ? undefined : spots[key];
      return spot ? new Map(order.map((i, p) => [i, wide(spot.reach[p], p, 0)])) : null;
    },
    answer: (line, state) => {
      if (silent && !line.length) return forcedCheck(state, wide(spots[''].reach[0], 0, 0), facts);
      const key = follow(line);
      const spot = key === null ? undefined : spots[key];
      const d = spot?.decision;
      if (!spot || !d) return null;
      return {
        ...facts,
        seat: state.toAct,
        moves: d.moves.map((m) => playable(m, state, m.type === 'bet' ? m.to : 0, stack)),
        play: d.strategy.map((row) => wide(row, d.player, NaN)),
        range: wide(spot.reach[d.player], d.player, 0),
        gains: d.gains.map((row) => wide(row, d.player, NaN, spot.put[d.player])),
      };
    },
  };
}
