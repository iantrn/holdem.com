import { byRules, narrow } from '../../strategy/rules.ts';
import {
  COMBOS,
  GUESSED,
  spread,
  without,
  type Answer,
  type Situation,
} from '../../strategy/situation.ts';
import { alive, postflopOrder, type TableState } from '../../strategy/table.ts';
import { Uncovered, type Ranges, type Stage, type Street, type Tools } from './stage.ts';

/** Tirages d'équité : pour relire une action passée, puis pour la décision étudiée. */
export const DRAWS = { past: 250, first: 400, most: 6000 };

/** Range supposée d'un joueur qui n'a pas encore parlé et qui entrera dans le coup : 40 % des mains. */
const LOOSE = Float32Array.from({ length: 169 }, (_, c) => {
  const [row, col] = [Math.floor(c / 13), c % 13];
  const high = Math.min(row, col);
  const low = Math.max(row, col);
  const suited = col > row;
  if (row === col) return 1;
  return high === 0 || low <= (suited ? 7 : 5) || (suited && low - high <= 2 && low < 10) ? 1 : 0;
});
const isBlind = (s: Situation, seat: number): boolean => {
  const { button, stacks } = s.setup;
  const after = (seat - button + stacks.length) % stacks.length;
  return stacks.length === 2 || after === 1 || after === 2;
};

/** Quatre joueurs ou plus : règles d'équité, décision par décision. */
export async function byEquity(
  tools: Tools,
  { s, states, from, acts, ranges, deadline }: Street,
): Promise<Stage> {
  const now = new Map(ranges);
  for (const [k, act] of acts.entries()) {
    const state = states[from + k];
    now.set(state.toAct, narrow(await ruled(tools, s, state, now, DRAWS.past), act));
    await tools.breathe();
  }
  const state = states[from + acts.length];
  const same = JSON.stringify(acts);
  const answer =
    state.phase === 'mises' && state.street === states[from].street
      ? await ruled(tools, s, state, now, null, deadline)
      : null;
  return {
    valued: false,
    gaps: () => [GUESSED],
    after: (line) => (JSON.stringify(line) === same ? now : null),
    answer: (line) => (JSON.stringify(line) === same ? answer : null),
  };
}

/** Conseil des règles pour une décision. `draws` : tirages, ou autant que l'échéance le permet. */
export async function ruled(
  { team, now, breathe }: Tools,
  s: Situation,
  state: TableState,
  ranges: Ranges,
  draws: number | null,
  deadline = 0,
): Promise<Answer> {
  const { setup } = s;
  const me = state.toAct;
  const board = s.board.slice(0, state.street ? state.street + 2 : 0);
  let others = alive(state).filter((i) => i !== me);
  let extra = 0;
  if (state.street === 0) {
    // Avant le flop, seuls ceux qui ont payé comptent, et un quart de ceux qui doivent encore parler.
    const blinds = state.seats.map((x, i) => x.bet > 0 && isBlind(s, i) && x.bet <= setup.big);
    const paid = others.filter((i) => state.seats[i].bet > 0 && !blinds[i]);
    extra = Math.max(paid.length ? 0 : 1, Math.round((others.length - paid.length) / 4));
    others = paid;
  }
  const rivals = [
    ...others.map((i) => without(ranges.get(i)!, board)),
    ...Array.from({ length: extra }, () => spread(LOOSE)),
  ];
  const input = Float32Array.from([
    board.length,
    ...board,
    rivals.length,
    ...rivals.flatMap((r) => [COMBOS, ...r]),
  ]);
  const roll = async (count: number, seed: number) => {
    try {
      return (await team[0].call('table_odds', [count, seed], input)).output;
    } catch {
      throw new Uncovered();
    }
  };
  const begun = now();
  let samples = draws ?? DRAWS.first;
  let equity = await roll(samples, 11);
  if (draws === null) {
    const each = Math.max(1e-3, (now() - begun) / samples);
    const more = Math.min(DRAWS.most, Math.floor((deadline - now() - 20) / each / 1.3));
    if (more > samples) {
      await breathe();
      equity = await roll((samples = more), 12);
    }
  }
  const order = postflopOrder([me, ...others], setup.button, setup.stacks.length);
  return byRules({
    state,
    equity,
    range: without(ranges.get(me)!, board),
    rivals: rivals.length,
    inPosition: order[order.length - 1] === me,
    big: setup.big,
    samples,
    lastStreet: state.street === 3,
  });
}
