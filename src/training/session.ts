import type { Concept } from '../domain/scenario.ts';
import type { Question } from './question.ts';

/** Nombre de questions d'une séance d'entraînement. */
export const SESSION_LENGTH = 10;

export interface Answered {
  question: Question;
  /** Index du choix. */
  choice: number;
}

export interface SessionRecap {
  done: number;
  /** Réponses recommandées ou acceptables. */
  good: number;
  /** Questions ratées, dans l'ordre, chacune une fois. */
  missed: Question[];
  /** Thèmes des questions ratées, du plus fréquent au plus rare. */
  toWork: Concept[];
}

export const verdictOf = ({ question, choice }: Answered) => question.choices[choice].verdict;

export function recapOf(answers: readonly Answered[]): SessionRecap {
  const missed = new Map<string, Question>();
  for (const a of answers) if (verdictOf(a) === 'mistake') missed.set(a.question.id, a.question);
  const themes = new Map<Concept, number>();
  for (const q of missed.values())
    for (const c of q.concepts) themes.set(c, (themes.get(c) ?? 0) + 1);
  return {
    done: answers.length,
    good: answers.filter((a) => verdictOf(a) !== 'mistake').length,
    missed: [...missed.values()],
    toWork: [...themes].sort((a, b) => b[1] - a[1]).map(([c]) => c),
  };
}
