import { COMBOS, GUESSED } from '../../strategy/situation.ts';
import type { SolverMove } from '../../strategy/solver.ts';
import {
  decodeMove,
  encodeActs,
  encodeMaybePrizes,
  encodeSetup,
  sameMove,
} from '../../strategy/table.ts';
import { READING } from './pace.ts';
import type { Ranges, Stage, Street, Tools } from './stage.ts';

/** Une rue à trois : après elle, plus personne ne mise. */
export async function solveThree(
  { team, now, breathe }: Tools,
  { s, from, ranges, acts, board, deadline }: Street,
): Promise<Stage> {
  const calculator = team[0];
  const players = [...ranges.keys()];
  const bets = [0.5, 1];
  const input = Float32Array.from([
    ...encodeSetup(s.setup),
    ...encodeMaybePrizes(s.prizes),
    board.length,
    ...board,
    ...encodeActs(s.acts.slice(0, from)),
    ...encodeActs(acts),
    ...[bets.length, ...bets, 1, 0.75, 2],
    players.length,
    ...players.flatMap((i) => [COMBOS, ...ranges.get(i)!]),
  ]);
  await calculator.call('street_open', [7], input);
  let deals = 0;
  let size = 500;
  let longest = 0;
  while (deals === 0 || now() + 1.5 * longest < deadline - READING) {
    const at = now();
    await calculator.call('street_step', [size]);
    deals += size;
    const took = now() - at;
    longest = Math.max(took, longest);
    // Des paquets d'environ 25 ms : assez pour ne pas compter, trop peu pour dépasser.
    if (took < 15) size *= 2;
    await breathe();
  }
  type Look = { seat: number; moves: SolverMove[]; rows: Float32Array[] };
  const looks = new Map<string, Look>();
  const visit = async (line: SolverMove[]): Promise<void> => {
    let found: Float32Array;
    try {
      found = (await calculator.call('street_look', [], Float32Array.from(encodeActs(line))))
        .output;
    } catch {
      return;
    }
    const count = found[1];
    const moves = Array.from({ length: count }, (_, a) =>
      decodeMove(found[2 + 2 * a], found[3 + 2 * a]),
    );
    const at = 2 + 2 * count;
    const rows = moves.map((_, a) => found.slice(at + a * COMBOS, at + (a + 1) * COMBOS));
    looks.set(JSON.stringify(line), { seat: found[0], moves, rows });
    for (const m of moves) await visit([...line, m]);
  };
  await visit([]);
  const after = (line: readonly SolverMove[]): Ranges | null => {
    const out = new Map(ranges);
    for (let k = 0; k < line.length; k++) {
      const look = looks.get(JSON.stringify(line.slice(0, k)));
      const a = look?.moves.findIndex((m) => sameMove(m, line[k])) ?? -1;
      if (!look || a < 0) return null;
      out.set(
        look.seat,
        out.get(look.seat)!.map((w, i) => w * look.rows[a][i]),
      );
    }
    return out;
  };
  return {
    valued: false,
    gaps: () => [GUESSED],
    after,
    answer: (line, state) => {
      const look = looks.get(JSON.stringify(line));
      const arrived = after(line);
      if (!look || !arrived) return null;
      return {
        seat: state.toAct,
        moves: look.moves,
        play: look.rows,
        range: arrived.get(state.toAct)!,
        gains: null,
        label: 'sans-garantie',
        method: 'rue',
        gap: null,
        iterations: deals,
        abstraction: { hands: 48, bets, sample: null, depth: 'rue' },
        distance: null,
        deadCards: false,
      };
    },
  };
}
