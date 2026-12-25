import type { Card } from '../../domain/cards.ts';
import { COMBOS, type Answer, type Gap, type Situation } from '../../strategy/situation.ts';
import type { SolverMove } from '../../strategy/solver.ts';
import type { TableState } from '../../strategy/table.ts';
import type { Calculator } from '../solver-session.ts';

/** Ce qu'il faut pour calculer : les calculateurs, l'heure, et une pause qui laisse passer une annulation. */
export interface Tools {
  team: Calculator[];
  now: () => number;
  breathe: () => Promise<void> | void;
}
/** Range de chaque place encore en jeu. */
export type Ranges = Map<number, Float32Array>;

/** Une rue à calculer. */
export interface Street {
  s: Situation;
  states: TableState[];
  /** Rang de son premier état, et cet état. */
  from: number;
  start: TableState;
  /** Actions que l'arbre doit contenir. */
  acts: SolverMove[];
  board: Card[];
  ranges: Ranges;
  deadline: number;
}

/** Une rue déjà calculée : elle répond à toutes ses décisions et donne les ranges qui en sortent. */
export interface Stage {
  /** Vrai si ses réponses chiffrent chaque action. */
  valued: boolean;
  /** Réponse à la décision qui suit `acts`. `null` : ces actions ne sont pas dans son arbre. */
  answer: (acts: readonly SolverMove[], state: TableState) => Answer | null;
  /** Ranges après `acts`, par place. `null` : même raison. */
  after: (acts: readonly SolverMove[]) => Map<number, Float32Array> | null;
  /** Écarts entre le coup et ce calcul, une fois `acts` jouées. */
  gaps: (acts: readonly SolverMove[]) => Gap[];
}
/** Action du calcul ramenée aux montants permis dans le coup. */
export function playable(m: SolverMove, state: TableState, to: number, stack: number): SolverMove {
  if (m.type !== 'bet') return m;
  if (!state.legal.raise) return { type: 'call' };
  const [low, high] = state.legal.raise;
  // À tapis dans le calcul : le tapis effectif. L'adversaire court déjà engagé, la relance permise peut le
  // dépasser : le surplus revient, c'est le même coup.
  return {
    type: 'bet',
    to:
      Math.round(to) >= stack
        ? Math.max(low, Math.min(stack, high))
        : Math.max(low, Math.min(high, Math.round(to))),
  };
}

export type Facts = Omit<Answer, 'seat' | 'moves' | 'play' | 'range' | 'gains'>;
/**
 * Au flop, l'arbre ne laisse pas le joueur hors de position miser dans le dernier relanceur : sa parole est
 * forcée, et le calcul commence après elle.
 */
export const forcedCheck = (state: TableState, range: Float32Array, facts: Facts): Answer => ({
  ...facts,
  seat: state.toAct,
  moves: [{ type: 'check' }],
  play: [new Float32Array(COMBOS).fill(1)],
  range,
  gains: null,
});
export const withoutForcedCheck = (line: readonly SolverMove[], silent: boolean) =>
  !silent || !line.length ? line : line[0].type === 'check' ? line.slice(1) : null;

export const top = (range: Float32Array) => range.reduce((m, x) => Math.max(m, x), 0);

/** Aucune méthode ne sait répondre. */
export class Uncovered extends Error {}
