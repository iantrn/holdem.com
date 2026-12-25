import type { Street } from '../domain/hand.ts';
import { CONCEPTS, type Concept, type Verdict } from '../domain/scenario.ts';
import {
  RANKED,
  SCENES,
  type PuzzleAsk,
  type PuzzleMove,
  type PuzzleStep,
  type SceneId,
} from '../strategy/puzzle.ts';
import { sideOf, type Choice } from './puzzles.ts';
import { reviewAfter, type ReviewCard } from './srs.ts';
import { wilson } from './stats.ts';

/**
 * Décisions notées par un calcul : puzzles et mains contre le bot. Elles servent à trouver les points
 * faibles. Une note heuristique n'entre jamais ici.
 */
export const ERROR_KINDS = ['passif', 'agressif', 'taille'] as const;
export type ErrorKind = (typeof ERROR_KINDS)[number];

export const SOURCES = ['puzzle', 'main'] as const;
export interface Decision {
  id: string;
  at: number;
  source: (typeof SOURCES)[number];
  concept: Concept;
  /** Place à la table. En tête-à-tête, « duel- » devant : les ranges n'y ont rien de commun. */
  position: string;
  street: Street;
  verdict: Verdict;
  error: ErrorKind | null;
  /** Perte par rapport à la meilleure action, en centièmes de grosse blinde. */
  loss: number;
}

/** Une action et sa note, d'où qu'elle vienne. */
export type Graded = Pick<PuzzleMove, 'type' | 'to'> & { verdict?: Verdict | undefined };

const FORCE = { fold: 0, check: 1, call: 1, bet: 2, raise: 2 } as const;
const force = (o: Graded): number => FORCE[o.type];

/**
 * Sens d'une erreur, face aux bonnes actions. Trop passif : le joueur engage moins qu'il ne faut. Trop
 * agressif : il engage plus. Mauvaise taille : miser était juste, pas ce montant.
 */
export function errorKind(options: readonly Graded[], picked: number, best: number): ErrorKind {
  const mine = force(options[picked]);
  const good = options.filter((o) => o.verdict !== undefined && o.verdict !== 'mistake').map(force);
  if (mine === 2 && good.includes(2)) return 'taille';
  if (good.length && good.every((f) => f > mine)) return 'passif';
  if (good.length && good.every((f) => f < mine)) return 'agressif';
  return force(options[best]) > mine ? 'passif' : 'agressif';
}

export const positionIn = (names: readonly string[], seat: number): string =>
  (names.length === 2 ? 'duel-' : '') + names[seat];

/** Décision d'un puzzle, prête à être gardée. */
export function decisionOf(
  step: PuzzleStep,
  ask: PuzzleAsk,
  picked: number,
): Omit<Decision, 'id' | 'at'> {
  const { verdict = 'mistake', loss } = ask.options[picked];
  return {
    source: 'puzzle',
    concept: SCENES.find((s) => s.id === step.scene)!.concept,
    position: positionIn(step.names, step.hero),
    street: step.states.at(-1)!.street,
    verdict,
    error: verdict === 'mistake' ? errorKind(ask.options, picked, ask.best) : null,
    loss: loss * ask.scale,
  };
}

/** Sous ce nombre de décisions comparables, rien n'est conclu. */
export const MIN_DECISIONS = 20;
/** Un point faible fait plus d'une erreur sur dix, même à la borne basse de l'intervalle à 95 %. */
export const WEAK_RATE = 0.1;

export interface Measure {
  count: number;
  mistakes: number;
  /** Perte moyenne par décision, bonnes réponses comprises, et sa marge à 95 %. */
  loss: number;
  margin: number;
  /** Erreurs de chaque sorte. */
  errors: Record<ErrorKind, number>;
}
export function measure(list: readonly Decision[]): Measure {
  const n = list.length;
  const errors = { passif: 0, agressif: 0, taille: 0 };
  let [sum, squares, mistakes] = [0, 0, 0];
  for (const d of list) {
    sum += d.loss;
    squares += d.loss * d.loss;
    if (d.verdict === 'mistake') mistakes++;
    if (d.error) errors[d.error]++;
  }
  const loss = n ? sum / n : 0;
  const variance = n > 1 ? Math.max(0, squares - n * loss * loss) / (n - 1) : 0;
  return { count: n, mistakes, loss, margin: 1.96 * Math.sqrt(variance / Math.max(1, n)), errors };
}
export const measured = (m: Measure): boolean => m.count >= MIN_DECISIONS;
export const isWeak = (m: Measure): boolean =>
  measured(m) && wilson(m.mistakes, m.count).low > WEAK_RATE;

/** Sorte d'erreur la plus fréquente. */
export const mainError = (m: Measure): ErrorKind =>
  ERROR_KINDS.reduce((a, b) => (m.errors[b] > m.errors[a] ? b : a));

export const DIMENSIONS = ['concept', 'position', 'street'] as const;
export type By = (typeof DIMENSIONS)[number];

export function split<K extends By>(
  list: readonly Decision[],
  by: K,
): Map<Decision[K], Decision[]> {
  const out = new Map<Decision[K], Decision[]>();
  for (const d of list) {
    const mine = out.get(d[by]);
    if (mine) mine.push(d);
    else out.set(d[by], [d]);
  }
  return out;
}

export interface Weakness {
  by: By;
  key: string;
  measure: Measure;
}
/** Points faibles, le plus coûteux d'abord. */
export function weaknesses(list: readonly Decision[]): Weakness[] {
  return DIMENSIONS.flatMap((by) =>
    [...split(list, by)].map(([key, mine]) => ({ by, key, measure: measure(mine) })),
  )
    .filter((w) => isWeak(w.measure))
    .sort((a, b) => b.measure.loss - a.measure.loss);
}

/** Bonnes réponses à la suite, une fois l'échéance passée, pour qu'un thème raté monte d'un palier. */
export const PASS = 3;

/**
 * Thèmes ratés à revoir, déduits des décisions. Une erreur ramène au premier palier, un jour ; trois bonnes
 * réponses de suite à l'échéance passent au suivant : 3, 7, 16 puis 35 jours. `list` : de la plus ancienne à
 * la plus récente.
 */
export function recalls(list: readonly Decision[]): Map<Concept, ReviewCard> {
  const cards = new Map<Concept, ReviewCard>();
  const streaks = new Map<Concept, number>();
  for (const { concept, verdict, at } of list) {
    const card = cards.get(concept) ?? null;
    if (verdict === 'mistake') {
      cards.set(concept, reviewAfter(card, concept, 'mistake', at)!);
      streaks.set(concept, 0);
    } else if (card && at >= card.due) {
      const streak = (streaks.get(concept) ?? 0) + 1;
      streaks.set(concept, streak % PASS);
      if (streak < PASS) continue;
      const after = reviewAfter(card, concept, 'best', at);
      if (after) cards.set(concept, after);
      else cards.delete(concept);
    }
  }
  return cards;
}

/** Pourquoi un thème est proposé : à l'échéance, point faible, raté depuis peu, ou peu joué. */
export type Why = 'rappel' | 'faible' | 'rate' | 'peu-joue';
export interface Target {
  scene: SceneId;
  concept: Concept;
  why: Why;
}

/**
 * Prochain thème de « Mes faiblesses ». Les thèmes arrivés à échéance et les points faibles passent
 * d'abord ; à défaut, ceux ratés depuis peu, puis les moins joués. Le thème précédent ne revient pas tout de
 * suite s'il y en a d'autres.
 */
export function nextTarget(
  list: readonly Decision[],
  now: number,
  choice: Choice,
  excluded: ReadonlySet<SceneId>,
  random: () => number,
  last?: Concept,
): Target {
  const scenes = RANKED.filter(
    (s) => !excluded.has(s.id) && (choice === 'melange' || sideOf(s.id) === choice),
  );
  const open = new Set<Concept>(scenes.map((s) => s.concept));
  const cards = recalls(list);
  const groups = split(list, 'concept');
  const count = (c: Concept) => groups.get(c)?.length ?? 0;
  const why = (c: Concept): Why => {
    const card = cards.get(c);
    if (card && card.due <= now) return 'rappel';
    if (isWeak(measure(groups.get(c) ?? []))) return 'faible';
    return card ? 'rate' : 'peu-joue';
  };
  const known = CONCEPTS.filter((c) => open.has(c)).map((concept) => ({
    concept,
    why: why(concept),
  }));
  const of = (...kinds: Why[]) => known.filter((x) => kinds.includes(x.why));
  let pool = of('rappel', 'faible');
  if (!pool.length) pool = of('rate');
  if (!pool.length) {
    const least = Math.min(...known.map((x) => count(x.concept)));
    pool = known.filter((x) => count(x.concept) === least);
  }
  const others = pool.filter((x) => x.concept !== last);
  if (others.length) pool = others;
  const target = pool[Math.floor(random() * pool.length)];
  const mine = scenes.filter((s) => s.concept === target.concept);
  return { ...target, scene: mine[Math.floor(random() * mine.length)].id };
}

const WEEK = 7 * 86_400_000;
/** Décisions des `weeks` dernières périodes de sept jours, la plus récente d'abord. */
export const weekly = (
  list: readonly Decision[],
  now: number,
  weeks: number,
): { from: number; measure: Measure }[] =>
  Array.from({ length: weeks }, (_, i) => {
    const from = now - (i + 1) * WEEK;
    return { from, measure: measure(list.filter((d) => d.at > from && d.at <= from + WEEK)) };
  });
