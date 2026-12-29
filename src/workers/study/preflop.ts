import {
  answerFromTable,
  effectiveStack,
  nearestTable,
  walk,
} from '../../strategy/preflop-table.ts';
import { narrow } from '../../strategy/rules.ts';
import {
  addGaps,
  GUESSED,
  spread,
  type Answer,
  type Gap,
  type Situation,
} from '../../strategy/situation.ts';
import type { TableState } from '../../strategy/table.ts';
import { DRAWS, ruled } from './equity.ts';
import type { Library } from './library.ts';
import type { Ranges, Tools } from './stage.ts';

/** Ce que la table préflop dit du coup. */
export interface Start {
  /** Réponse à la décision étudiée, si elle est avant le flop et dans la table. */
  answer: Answer | null;
  /** Ranges après les `known` premières actions, que la table connaît. */
  ranges: Ranges;
  known: number;
  gaps: Gap[];
  /** Table suivie. */
  id: string | undefined;
}

export async function readPreflop(
  library: Library,
  s: Situation,
  states: TableState[],
): Promise<Start> {
  const state = states[states.length - 1];
  if (s.ranges && state.street > 0)
    return {
      answer: null,
      ranges: new Map(
        s.ranges.flatMap((r, i) => (r ? [[i, spread(Float32Array.from(r))] as const] : [])),
      ),
      known: states.findIndex((x) => x.street > 0),
      gaps: [],
      id: 'bibliotheque',
    };
  const index = await library.index();
  const file = nearestTable(index.preflop, s, effectiveStack(s, states));
  const table = file && (await library.preflop(file));
  const path = table && walk(table, s, states);
  return {
    answer:
      state.street === 0 && table && path?.node ? answerFromTable(table, s, state, path) : null,
    ranges: new Map(
      s.setup.stacks.map((_, i) => [i, spread(path?.ranges[i] ?? new Float32Array(169).fill(1))]),
    ),
    known: path?.known ?? 0,
    // Une table qui n'a servi à rien n'a pas d'écart avec le coup.
    gaps: path?.known ? [...path.gaps] : [],
    id: file?.id,
  };
}

/** Suit les règles pour les actions d'avant le flop que la table ne connaît pas. */
export async function guessPreflop(
  tools: Tools,
  s: Situation,
  states: TableState[],
  { ranges, known, gaps }: Start,
): Promise<void> {
  const flop = states.findIndex((x) => x.street > 0);
  const end = flop < 0 ? s.acts.length : flop;
  for (let k = known; k < end; k++) {
    addGaps(gaps, [GUESSED]);
    const answer = await ruled(tools, s, states[k], ranges, DRAWS.past);
    ranges.set(states[k].toAct, narrow(answer, s.acts[k]));
  }
}
