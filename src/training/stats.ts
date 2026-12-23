import type { Position, Street } from '../domain/hand.ts';
import { CONCEPTS, type Concept, type Verdict } from '../domain/scenario.ts';
import type { QuestionKind } from './question.ts';

export const MODES = ['adaptatif', 'defi', 'theme', 'rush', 'revision', 'lecon'] as const;
export type Mode = (typeof MODES)[number];

/** Une réponse à un exercice. */
export interface Attempt {
  id?: number;
  at: number;
  questionId: string;
  kind: QuestionKind;
  mode: Mode;
  concepts: Concept[];
  difficulty: number;
  street: Street | null;
  position: Position | null;
  stack: number | null;
  verdict: Verdict;
  /** Index du choix. */
  choice: number;
  /** Temps de réponse. */
  ms: number;
}

export const bestRush = (runs: readonly { correct: number }[]): number =>
  runs.reduce((best, r) => Math.max(best, r.correct), 0);

export interface Tally {
  count: number;
  /** Réponses recommandées ou acceptables. */
  good: number;
  best: number;
  mistakes: number;
}

export const tally = (attempts: readonly Attempt[]): Tally => {
  const t = { count: attempts.length, good: 0, best: 0, mistakes: 0 };
  for (const a of attempts) {
    if (a.verdict === 'mistake') t.mistakes++;
    else t.good++;
    if (a.verdict === 'best') t.best++;
  }
  return t;
};

/** Intervalle de Wilson à 95 % : reste correct sur de petits échantillons. */
export function wilson(good: number, count: number): { low: number; high: number } {
  if (!count) return { low: 0, high: 1 };
  const z = 1.96;
  const p = good / count;
  const d = 1 + (z * z) / count;
  const mid = (p + (z * z) / (2 * count)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / count + (z * z) / (4 * count * count))) / d;
  return { low: Math.max(0, mid - half), high: Math.min(1, mid + half) };
}

/** Sous ce nombre de réponses, aucun diagnostic n'est affiché. */
export const MIN_SAMPLE = 10;

export type Dimension = 'concept' | 'street' | 'position' | 'stack' | 'kind';

export function groupBy(attempts: readonly Attempt[], dimension: Dimension): Map<string, Tally> {
  const groups = new Map<string, Attempt[]>();
  const add = (key: string, a: Attempt) => {
    const list = groups.get(key);
    if (list) list.push(a);
    else groups.set(key, [a]);
  };
  for (const a of attempts) {
    if (dimension === 'concept') a.concepts.forEach((c) => add(c, a));
    else if (dimension === 'stack') {
      if (a.stack !== null) add(a.stack <= 25 ? 'court' : a.stack <= 60 ? 'moyen' : 'profond', a);
    } else {
      const key = a[dimension];
      if (key !== null) add(key, a);
    }
  }
  return new Map([...groups].map(([k, v]) => [k, tally(v)]));
}

/** Points faibles : thèmes dont tout l'intervalle de réussite est sous la moyenne. */
export function weakConcepts(attempts: readonly Attempt[]): { concept: Concept; tally: Tally }[] {
  const all = tally(attempts);
  if (all.count < MIN_SAMPLE) return [];
  const average = all.good / all.count;
  const groups = groupBy(attempts, 'concept');
  return CONCEPTS.flatMap((concept) => {
    const t = groups.get(concept);
    return t && t.count >= MIN_SAMPLE && wilson(t.good, t.count).high < average
      ? [{ concept, tally: t }]
      : [];
  }).sort((a, b) => a.tally.good / a.tally.count - b.tally.good / b.tally.count);
}

/** Poids de priorité par thème pour l'entraînement adaptatif : manque de réussite ou de pratique. */
export function conceptNeeds(attempts: readonly Attempt[]): Map<Concept, number> {
  const groups = groupBy(attempts, 'concept');
  return new Map(
    CONCEPTS.map((c) => {
      const t = groups.get(c) ?? { count: 0, good: 0 };
      // Estimation lissée : deux réponses fictives, une bonne et une mauvaise.
      return [c, 1 - (t.good + 1) / (t.count + 2)];
    }),
  );
}

const WEEK = 7 * 86_400_000;

/** Réponses des `weeks` dernières périodes de sept jours, la plus ancienne d'abord. */
export function byWeek(
  attempts: readonly Attempt[],
  now: number,
  weeks: number,
): { from: number; tally: Tally }[] {
  const lists = Array.from({ length: weeks }, (): Attempt[] => []);
  for (const a of attempts) {
    const age = Math.floor((now - a.at) / WEEK);
    if (age >= 0 && age < weeks) lists[weeks - 1 - age].push(a);
  }
  return lists.map((list, i) => ({ from: now - (weeks - i) * WEEK, tally: tally(list) }));
}
