import { followFlop, narrowBy, nearestFlop } from '../../strategy/flop-table.ts';
import { COMBOS, distanceOf } from '../../strategy/situation.ts';
import type { SolverMove } from '../../strategy/solver.ts';
import { sameMove } from '../../strategy/table.ts';
import type { Pair } from './duel.ts';
import type { Library } from './library.ts';
import {
  forcedCheck,
  playable,
  withoutForcedCheck,
  type Ranges,
  type Stage,
  type Street,
} from './stage.ts';

/** Flop résolu d'avance le plus proche. `null` : aucun ne ressemble assez. */
export async function readFlop(
  library: Library,
  { s, start, acts, board }: Street,
  { order, ranges, leader, stack }: Pair,
): Promise<Stage | null> {
  const { flops } = await library.index();
  const near = s.prizes ? null : nearestFlop(flops, { pot: start.pot, stack, leader, ranges });
  const table = near && (await library.flop(near.spot, board));
  if (!near || !table) return null;
  const { spot } = near;
  const silent = table.nodes[0].player === 1;
  const walkTo = (whole: readonly SolverMove[]) => {
    const line = withoutForcedCheck(whole, silent);
    const found = line && followFlop(table, spot, start.pot, line);
    return found?.path.length === line?.length ? found : null;
  };
  if (!walkTo(acts)) return null;
  return {
    valued: false,
    gaps: (line) => [...near.gaps, ...(walkTo(line)?.gaps ?? [])],
    after: (line) => {
      const found = walkTo(line);
      if (!found) return null;
      const out: Ranges = new Map(order.map((i, p) => [i, ranges[p]]));
      for (const { node, move } of found.path) {
        const seat = order[table.nodes[node].player];
        out.set(seat, narrowBy(out.get(seat)!, table.play(node)[move]));
      }
      return out;
    },
    answer: (line, state) => {
      if (silent && !line.length)
        return forcedCheck(state, ranges[0], {
          label: 'precalcule',
          method: 'table-flop',
          gap: { value: spot.gap, of: 'pot' },
          iterations: spot.iterations,
          abstraction: { hands: COMBOS, bets: [], sample: spot.sample, depth: 'fin' },
          distance: distanceOf(near.gaps),
          deadCards: false,
        });
      const found = walkTo(line);
      if (found?.node == null) return null;
      const { moves } = table.nodes[found.node];
      const scale = start.pot / spot.pot;
      let range = ranges[order.indexOf(state.toAct)];
      for (const { node, move } of found.path)
        if (order[table.nodes[node].player] === state.toAct)
          range = narrowBy(range, table.play(node)[move]);
      return {
        ...merge(
          moves.map((m) => playable(m, state, m.type === 'bet' ? m.to * scale : 0, stack)),
          table.play(found.node),
        ),
        seat: state.toAct,
        range,
        gains: null,
        label: 'precalcule',
        method: 'table-flop',
        gap: { value: spot.gap, of: 'pot' },
        iterations: spot.iterations,
        abstraction: { hands: COMBOS, bets: [0.33, 0.75], sample: spot.sample, depth: 'fin' },
        distance: distanceOf([...near.gaps, ...found.gaps]),
        deadCards: false,
      };
    },
  };
}

/** Deux actions qui reviennent au même après arrondi n'en font qu'une. */
function merge(
  moves: SolverMove[],
  play: Float32Array[],
): { moves: SolverMove[]; play: Float32Array[] } {
  const out: { moves: SolverMove[]; play: Float32Array[] } = { moves: [], play: [] };
  moves.forEach((m, a) => {
    const same = out.moves.findIndex((x) => sameMove(x, m));
    if (same < 0) {
      out.moves.push(m);
      out.play.push(play[a]);
    } else out.play[same] = out.play[same].map((x, i) => x + play[a][i]);
  });
  return out;
}
