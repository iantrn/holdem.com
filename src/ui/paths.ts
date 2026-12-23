import { cardToString } from '../domain/cards.ts';
import { potTotal, visibleBoard, type HandState } from '../domain/hand.ts';
import type { LessonProgress } from '../storage/db.ts';
import { opponentRange } from '../strategy/opponents.ts';
import { formatRange } from '../strategy/ranges.ts';
import type { Filters } from '../training/bank.ts';

export const drillPath = (f: Partial<Filters>): string =>
  `/exercices/serie?f=${encodeURIComponent(JSON.stringify(f))}`;

export const lessonPath = (id: string, step: number | 'quiz' = 1): string =>
  `/apprendre/${id}${step === 1 ? '' : `/${step}`}`;

/** Où reprendre une leçon commencée : la dernière partie ouverte, ou le quiz s'il a été tenté. */
export function resumePath(id: string, p: LessonProgress | undefined): string {
  if (!p || p.completedAt) return lessonPath(id);
  return lessonPath(id, p.bestScore === null ? Math.max(1, p.block) : 'quiz');
}

/**
 * Le flop d'une main, prêt à résoudre : ranges estimées d'après les actions d'avant le flop, pot et
 * plus petit tapis. `null` si le flop n'oppose pas exactement deux joueurs qui ont encore des jetons.
 */
export function solverPath(states: readonly HandState[]): string | null {
  const flop = states.find((s) => s.street === 'flop' && s.status === 'betting');
  if (!flop || visibleBoard(flop).length !== 3) return null;
  const seats = flop.folded.flatMap((out, i) => (out ? [] : [i]));
  if (seats.length !== 2 || seats.some((i) => flop.stacks[i] === 0)) return null;
  const first = flop.toAct;
  const second = seats.find((i) => i !== first)!;
  const range = (seat: number) => formatRange(opponentRange(flop, seat, []).grid);
  const raiser = flop.log.findLast((e) => e.street === 'preflop' && e.type === 'raise')?.seat;
  return `/etudier/solveur?${new URLSearchParams({
    tableau: visibleBoard(flop).map(cardToString).join(' '),
    hors: range(first),
    en: range(second),
    relanceur: raiser === first ? 'hors' : raiser === second ? 'en' : 'aucun',
    pot: String(potTotal(flop) / 100),
    tapis: String(Math.min(...seats.map((i) => flop.stacks[i])) / 100),
  }).toString()}`;
}
