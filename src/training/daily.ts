import type { Verdict } from '../domain/scenario.ts';
import { rngFrom, type Rng } from '../domain/rng.ts';
import { RANKED, type PuzzleRef, type SceneId } from '../strategy/puzzle.ts';
import { dailyQuestion, nextQuestion, NO_FILTERS } from './bank.ts';
import { nextTarget, type Decision } from './decisions.ts';
import { missedPuzzles, type PuzzleAttempt, type PuzzleMode } from './puzzles.ts';
import { weakConcepts, type Attempt, type Mode } from './stats.ts';

/** Longueur visée d'une séance du jour. */
export const DAILY_LENGTH = 10;
/** Part la plus grande de chaque source : aucune ne prend toute la séance. */
const MOST = { due: 3, missed: 2, weak: 2 };
/** Questions d'une première séance, après la leçon. */
const FIRST_QUESTIONS = 5;

/** Une étape garde le mode de son exercice d'origine, donc sa cote et son enregistrement. */
export type Step =
  | { type: 'lecon'; id: string }
  | {
      type: 'question';
      id: string;
      mode: Extract<Mode, 'revision' | 'theme' | 'defi' | 'adaptatif'>;
    }
  /** Erreur à refaire : ce coup précis, d'une version précise. */
  | { type: 'puzzle'; mode: 'erreurs'; scene: SceneId; seed: number; version: string }
  /** Puzzle tiré du jour : sans `scene`, celui du jour. */
  | { type: 'puzzle'; mode: Extract<PuzzleMode, 'faiblesses' | 'classique'>; scene: SceneId }
  | { type: 'puzzle'; mode: 'jour' };

export interface StepResult {
  verdict: Verdict;
  /** Retour prévu en révision. */
  due?: number;
}
/** Séance commencée, gardée jusqu'au lendemain. `null` : étape passée. */
export interface DailySession {
  day: number;
  steps: Step[];
  results: (StepResult | null)[];
}

export interface History {
  day: number;
  now: number;
  /** Questions arrivées à échéance, la plus ancienne d'abord. */
  due: readonly string[];
  /** Réponses et puzzles, du plus récent au plus ancien. */
  attempts: readonly Attempt[];
  puzzles: readonly PuzzleAttempt[];
  /** Décisions de puzzles et de mains, de la plus ancienne à la plus récente. */
  decisions: readonly Decision[];
  rating: number;
  /** Première leçon, tant qu'aucune n'est terminée. */
  firstLesson: string | null;
  /** Question et puzzle du jour déjà faits. */
  done: { question: boolean; puzzle: boolean };
}

/**
 * Compose la séance : révisions échues, erreurs de puzzle, points faibles établis, puis de quoi s'exercer, et
 * la question et le puzzle du jour pour finir. La graine vient du jour : la même histoire donne la même séance.
 */
export function composeDaily(h: History): Step[] {
  const rng = rngFrom(`seance-${h.day}`);
  const steps: Step[] = [];
  const used = new Set<string>();
  const ask = (id: string | undefined, mode: Extract<Step, { type: 'question' }>['mode']) => {
    if (id === undefined || used.has(id)) return;
    used.add(id);
    steps.push({ type: 'question', id, mode });
  };
  const daily = dailyQuestion(h.day).id;
  const drawn = (f: Partial<typeof NO_FILTERS>, rating: number | null) =>
    nextQuestion(
      { ...NO_FILTERS, ...f },
      {
        rating,
        recent: [...used, daily, ...h.attempts.slice(0, 40).map((a) => a.questionId)],
        weak: new Map(),
      },
      rng,
    )?.id;

  const played = h.puzzles.length > 0;
  const answered = h.attempts.length > 0;
  if (!played && !answered && h.firstLesson !== null) {
    steps.push({ type: 'lecon', id: h.firstLesson });
    for (let i = 0; i < FIRST_QUESTIONS; i++) ask(drawn({ maxDifficulty: 1 }, null), 'adaptatif');
    return steps;
  }

  for (const id of h.due.slice(0, MOST.due)) ask(id, 'revision');
  // Le numéro de version du dernier puzzle joué : charger le module de calcul ici coûterait trop à l'accueil.
  const { version = '' } = h.puzzles[0] ?? {};
  for (const { scene, seed } of missedPuzzles(h.puzzles, version, 'melange').slice(0, MOST.missed))
    steps.push({ type: 'puzzle', mode: 'erreurs', scene, seed, version });
  for (const scene of weakScenes(h, rng)) steps.push({ type: 'puzzle', mode: 'faiblesses', scene });
  const weak = weakConcepts(h.attempts)[0];
  if (weak)
    for (let i = 0; i < MOST.weak; i++) ask(drawn({ concepts: [weak.concept] }, h.rating), 'theme');

  const last: Step[] = [];
  if (!h.done.question && !used.has(daily)) {
    used.add(daily);
    last.push({ type: 'question', id: daily, mode: 'defi' });
  }
  // Un puzzle du jour ne s'impose pas à qui n'en a jamais joué.
  if (played && !h.done.puzzle) last.push({ type: 'puzzle', mode: 'jour' });
  // Le reste suit ce que le joueur pratique : exercices, puzzles, ou les deux en alternance.
  for (let i = 0; steps.length + last.length < DAILY_LENGTH && i < 2 * DAILY_LENGTH; i++)
    if (played && (!answered || i % 2 === 0))
      steps.push({ type: 'puzzle', mode: 'classique', scene: RANKED[rng.int(RANKED.length)].id });
    else ask(drawn({}, h.rating), 'adaptatif');
  return [...steps, ...last];
}

/** Scénarios de puzzle dont le thème est à revoir ou établi comme faible. */
function weakScenes({ decisions, now }: History, rng: Rng): SceneId[] {
  const out: SceneId[] = [];
  let last: Decision['concept'] | undefined;
  for (let i = 0; i < MOST.weak && decisions.length; i++) {
    const x = nextTarget(decisions, now, 'melange', new Set(), () => rng.next(), last);
    if (x.why !== 'rappel' && x.why !== 'faible') break;
    out.push(x.scene);
    last = x.concept;
  }
  return out;
}

/** Graines à essayer pour une étape tirée du jour : la première qui donne un coup est retenue. */
export function* stepSeeds(day: number, at: number, scene: SceneId): Generator<PuzzleRef> {
  const rng = rngFrom(`seance-${day}-${at}`);
  for (;;) yield { scene, seed: rng.int(2 ** 32) };
}

export interface Contents {
  lessons: number;
  reviews: number;
  puzzles: number;
  questions: number;
  challenge: number;
}
export function contentsOf(steps: readonly Step[]): Contents {
  const count = (ok: (s: Step) => boolean) => steps.filter(ok).length;
  const question = (s: Step, mode: string) => s.type === 'question' && s.mode === mode;
  return {
    lessons: count((s) => s.type === 'lecon'),
    reviews: count((s) => question(s, 'revision')),
    puzzles: count((s) => s.type === 'puzzle'),
    questions: count((s) => question(s, 'theme') || question(s, 'adaptatif')),
    challenge: count((s) => question(s, 'defi')),
  };
}
/** Étape suivante d'une séance commencée. Égale à sa longueur : elle est finie. */
export const nextStep = (s: DailySession): number => s.results.length;
