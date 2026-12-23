import { SCENARIOS, scenarioById } from '../content/scenarios/index.ts';
import { resolveScenario, type Concept, type Scenario } from '../domain/scenario.ts';
import type { Action } from '../domain/hand.ts';
import { pick, rngFrom, shuffle, type Rng } from '../domain/rng.ts';
import { GENERATED_KINDS, generateQuestion } from './generators.ts';
import type { GeneratedKind, Question, QuestionKind } from './question.ts';
import { DIFFICULTY_RATING } from './rating.ts';

const fr = (amount: number) => (amount / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 });

export function actionLabel(action: Action, callAmount: number, allInTo: number): string {
  switch (action.type) {
    case 'fold':
      return 'Se coucher';
    case 'check':
      return 'Parole';
    case 'call':
      return `Suivre ${fr(callAmount)} bb`;
    case 'bet':
      return action.to === allInTo ? `Tapis, ${fr(action.to)} bb` : `Miser ${fr(action.to)} bb`;
    case 'raise':
      return action.to === allInTo
        ? `Tapis, ${fr(action.to)} bb`
        : `Relancer à ${fr(action.to)} bb`;
  }
}

export function scenarioQuestion(scenario: Scenario): Question {
  const r = resolveScenario(scenario);
  const allIn = r.state.streetBets[scenario.hero] + r.state.stacks[scenario.hero];
  const stacks = scenario.setup.stacks;
  const rivals = stacks.filter((_, i) => i !== scenario.hero && !r.state.folded[i]);
  return {
    id: `spot:${scenario.id}`,
    kind: 'spot',
    difficulty: scenario.difficulty,
    concepts: scenario.concepts,
    title: scenario.title,
    prompt: scenario.objective,
    scenario,
    facts: [],
    choices: r.options.map(({ action, option }) => ({
      label: actionLabel(action, r.legal.callAmount, allIn),
      verdict: option.verdict,
      why: option.why,
      action: action.type,
    })),
    explanation: scenario.explanation,
    assumptions: scenario.assumptions,
    lessons: scenario.lessons,
    basis: 'heuristique',
    street: r.state.street,
    position: r.position,
    stack: Math.min(stacks[scenario.hero], Math.max(...rivals)) / 100,
  };
}

/** Reconstruit une question à partir de son identifiant. null si elle n'existe plus. */
export function questionById(id: string): Question | null {
  const [source, kind, ...seed] = id.split(':');
  if (source === 'spot') {
    const s = scenarioById(kind);
    return s ? scenarioQuestion(s) : null;
  }
  if (source === 'gen' && (GENERATED_KINDS as string[]).includes(kind) && seed.length)
    return generateQuestion(kind as GeneratedKind, seed.join(':'));
  return null;
}

export interface Filters {
  kinds: QuestionKind[];
  concepts: Concept[];
  streets: string[];
  positions: string[];
  /** Tranches de tapis effectif. */
  stacks: ('court' | 'moyen' | 'profond')[];
  minDifficulty: number;
  maxDifficulty: number;
}
export const NO_FILTERS: Filters = {
  kinds: [],
  concepts: [],
  streets: [],
  positions: [],
  stacks: [],
  minDifficulty: 1,
  maxDifficulty: 5,
};

export const stackBand = (bb: number): Filters['stacks'][number] =>
  bb <= 25 ? 'court' : bb <= 60 ? 'moyen' : 'profond';

export function matches(q: Question, f: Filters): boolean {
  const any = <T>(list: T[], value: T | null) =>
    !list.length || (value !== null && list.includes(value));
  return (
    any(f.kinds, q.kind) &&
    (!f.concepts.length || q.concepts.some((c) => f.concepts.includes(c))) &&
    any(f.streets, q.street) &&
    any(f.positions, q.position) &&
    any(f.stacks, q.stack === null ? null : stackBand(q.stack)) &&
    q.difficulty >= f.minDifficulty &&
    q.difficulty <= f.maxDifficulty
  );
}

let spots: Question[] | null = null;
export const allSpots = (): Question[] => (spots ??= SCENARIOS.map(scenarioQuestion));
export const matchingSpots = (f: Filters): Question[] => allSpots().filter((q) => matches(q, f));

const TRIALS = Array.from({ length: 24 }, (_, i) => i);
let lastKinds: { key: string; kinds: GeneratedKind[] } | null = null;

/**
 * Types générés qui peuvent satisfaire les filtres, vérifié sur un échantillon fixe.
 * Le dernier résultat est gardé : le calcul prend 20 ms et les filtres changent rarement.
 */
export function matchingKinds(f: Filters): GeneratedKind[] {
  const key = JSON.stringify(f);
  if (lastKinds?.key === key) return lastKinds.kinds;
  const kinds = GENERATED_KINDS.filter(
    (k) =>
      (!f.kinds.length || f.kinds.includes(k)) &&
      // S'arrête au premier essai qui convient : sans filtre, un seul par type.
      TRIALS.some((i) => matches(generateQuestion(k, `essai-${i}`), f)),
  );
  lastKinds = { key, kinds };
  return kinds;
}

export interface PickContext {
  /** Cote d'entraînement : la difficulté visée en dépend. null : pas d'adaptation. */
  rating: number | null;
  /** Réponses récentes, de la plus récente à la plus ancienne. */
  recent: readonly string[];
  /** Thèmes à renforcer, avec un poids de 0 à 1. */
  weak: ReadonlyMap<Concept, number>;
}

/**
 * Choisit la prochaine question : proche du niveau, plutôt sur un thème faible, sans répétition récente.
 * Rend null si aucun exercice ne correspond aux filtres.
 */
export function nextQuestion(f: Filters, ctx: PickContext, rng: Rng): Question | null {
  const recent = new Set(ctx.recent);
  const kinds = matchingKinds(f);
  const candidates: Question[] = shuffle(matchingSpots(f), rng).filter((q) => !recent.has(q.id));
  for (let i = 0; i < 24 && kinds.length; i++) {
    const q = generateQuestion(pick(kinds, rng), rng.int(1e9).toString(36));
    if (matches(q, f)) candidates.push(q);
  }
  if (!candidates.length) return pickOrNull(matchingSpots(f), rng);
  const weight = (q: Question) => {
    const gap = ctx.rating === null ? 0 : (DIFFICULTY_RATING[q.difficulty] - ctx.rating) / 200;
    const need = Math.max(0, ...q.concepts.map((c) => ctx.weak.get(c) ?? 0));
    return Math.exp(-(gap * gap)) * (1 + 2 * need) * (q.kind === 'spot' ? 1.5 : 1) + 1e-6;
  };
  const weights = candidates.map(weight);
  let x = rng.next() * weights.reduce((a, b) => a + b, 0);
  return candidates[weights.findIndex((w) => (x -= w) < 0)] ?? candidates[0];
}
const pickOrNull = (list: Question[], rng: Rng): Question | null =>
  list.length ? pick(list, rng) : null;

const DAY = 86_400_000;
/** Numéro du jour civil local. */
export function dayNumber(ms: number, timezoneOffsetMinutes: number): number {
  return Math.floor((ms - timezoneOffsetMinutes * 60_000) / DAY);
}

/** Défi d'un jour : tous les spots passent une fois avant qu'un seul ne revienne. */
export function dailyQuestion(day: number): Question {
  const all = allSpots();
  const cycle = Math.floor(day / all.length);
  const order = shuffle(
    all.map((_, i) => i),
    rngFrom(`defi-${cycle}`),
  );
  return all[order[((day % all.length) + all.length) % all.length]];
}

/** Rush : la difficulté monte d'un cran toutes les trois bonnes réponses. */
export function rushQuestion(correct: number, rng: Rng, recent: readonly string[]): Question {
  const level = Math.min(5, 1 + Math.floor(correct / 3));
  const f = { ...NO_FILTERS, minDifficulty: Math.max(1, level - 1), maxDifficulty: level };
  return nextQuestion(f, { rating: null, recent, weak: new Map() }, rng)!;
}
