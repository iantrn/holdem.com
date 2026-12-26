import { CONCEPTS, type Concept, type Verdict } from '../domain/scenario.ts';
import { SCENES } from '../strategy/puzzle.ts';
import type { Decision } from './decisions.ts';
import { wilson, type Attempt } from './stats.ts';

/** Du plus bas au plus haut. */
export const MASTERY = ['renforcer', 'en-cours', 'acquis'] as const;
export type Mastery = (typeof MASTERY)[number];

/** Sous ce nombre de réponses, aucun état. */
export const MIN_ANSWERS = 20;
/** Seules les dernières comptent : quelques erreurs de suite font redescendre un thème acquis. */
export const LAST_ANSWERS = 30;
/** Taux visé. Règle heuristique, la même pour tous les thèmes. */
export const SOLID_RATE = 0.75;

/** Thèmes qui ont des puzzles, donc assez de questions différentes. Les autres n'en ont que quelques-unes. */
export const MASTERABLE: readonly Concept[] = CONCEPTS.filter((c) =>
  SCENES.some((s) => s.concept === c),
);

interface Answer {
  /** Une question refaite ne prouve rien de plus : seule sa dernière réponse compte. */
  id: string;
  at: number;
  verdict: Verdict;
}

/** État d'un thème pour une source : tout l'intervalle à 95 % est au-dessus du taux visé, ou en dessous. */
export function masteryOf(answers: readonly Answer[]): Mastery | null {
  const seen = new Set<string>();
  const last = [...answers]
    .sort((a, b) => b.at - a.at)
    .filter(({ id }) => !seen.has(id) && seen.add(id))
    .slice(0, LAST_ANSWERS);
  if (last.length < MIN_ANSWERS) return null;
  const { low, high } = wilson(last.filter((a) => a.verdict !== 'mistake').length, last.length);
  return low >= SOLID_RATE ? 'acquis' : high < SOLID_RATE ? 'renforcer' : 'en-cours';
}

/**
 * État de chaque thème. Exercices et décisions calculées sont jugés à part, sans mélanger leurs réponses ;
 * la source la plus basse donne l'état.
 */
export function mastery(
  attempts: readonly Attempt[],
  decisions: readonly Decision[],
): Map<Concept, Mastery> {
  return new Map(
    CONCEPTS.flatMap((concept) => {
      const states = [
        masteryOf(
          attempts
            .filter((a) => a.concepts.includes(concept))
            .map((a) => ({ id: a.questionId, at: a.at, verdict: a.verdict })),
        ),
        masteryOf(decisions.filter((d) => d.concept === concept)),
      ];
      const lowest = MASTERY.find((m) => states.includes(m));
      return lowest ? [[concept, lowest] as const] : [];
    }),
  );
}
