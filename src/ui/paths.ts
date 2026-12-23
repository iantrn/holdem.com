import type { LessonProgress } from '../storage/db.ts';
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
