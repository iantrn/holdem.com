/**
 * Cote d'entraînement, de type Glicko-1 : chaque exercice joue le rôle d'un adversaire de cote fixe.
 * Elle mesure la réussite aux exercices de cette application, rien d'autre.
 */
export interface Rating {
  value: number;
  /** Écart type de l'estimation. */
  deviation: number;
  /** Réponses prises en compte. */
  count: number;
  /** Dernière mise à jour, en ms. */
  at: number;
}

export const START_RATING: Rating = { value: 1000, deviation: 160, count: 0, at: 0 };
export const DIFFICULTY_RATING: Record<number, number> = {
  1: 800,
  2: 1000,
  3: 1200,
  4: 1400,
  5: 1600,
};

const MIN_DEVIATION = 45;
const MAX_DEVIATION = 160;
/** Incertitude ajoutée par jour sans pratique. */
const DRIFT_PER_DAY = 6;
const Q = Math.LN10 / 400;
const DAY = 86_400_000;
const EXERCISE_DEVIATION = 60;

const g = (rd: number) => 1 / Math.sqrt(1 + (3 * Q * Q * rd * rd) / (Math.PI * Math.PI));

export const expectedScore = (rating: number, difficulty: number): number =>
  1 / (1 + 10 ** ((-g(EXERCISE_DEVIATION) * (rating - DIFFICULTY_RATING[difficulty])) / 400));

/** `score` : 1 recommandée, 0,75 acceptable, 0 erreur. */
export function updateRating(r: Rating, difficulty: number, score: number, at: number): Rating {
  const days = r.at ? Math.max(0, (at - r.at) / DAY) : 0;
  const rd = Math.min(MAX_DEVIATION, Math.sqrt(r.deviation ** 2 + DRIFT_PER_DAY ** 2 * days));
  const expected = expectedScore(r.value, difficulty);
  const weight = g(EXERCISE_DEVIATION);
  const information = Q * Q * weight * weight * expected * (1 - expected);
  const precision = 1 / rd ** 2 + information;
  return {
    value: Math.min(2200, Math.max(400, r.value + (Q / precision) * weight * (score - expected))),
    deviation: Math.max(MIN_DEVIATION, Math.sqrt(1 / precision)),
    count: r.count + 1,
    at,
  };
}

/** Avant ce nombre de réponses, la cote est affichée comme provisoire. */
export const PROVISIONAL_COUNT = 20;
