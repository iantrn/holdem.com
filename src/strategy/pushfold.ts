import pushfold from './data/pushfold.json' with { type: 'json' };
import { parseRange, type Range } from './ranges.ts';

export interface PushFold {
  /** Tapis de chaque joueur, en bb. */
  stack: number;
  push: Range;
  call: Range;
  /** Gain moyen de la petite blinde, en bb. */
  value: number;
  exploitability: number;
}
export const PUSH_FOLD_GAME = pushfold.game;
export const PUSH_FOLD_METHOD = pushfold.method;
export const PUSH_FOLD: PushFold[] = pushfold.solutions.map((s) => ({
  stack: s.stack,
  push: parseRange(s.push),
  call: parseRange(s.call),
  value: s.value,
  exploitability: s.exploitability,
}));

/** Solution calculée pour la profondeur la plus proche, null au-delà des profondeurs calculées. */
export function pushFoldAt(stackBb: number): PushFold | null {
  const last = PUSH_FOLD[PUSH_FOLD.length - 1];
  if (stackBb > last.stack + 0.5) return null;
  return PUSH_FOLD.reduce((best, s) =>
    Math.abs(s.stack - stackBb) < Math.abs(best.stack - stackBb) ? s : best,
  );
}
