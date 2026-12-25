import type { Verdict } from '../domain/scenario.ts';
import { rngFrom } from '../domain/rng.ts';
import {
  RANKED,
  SCENES,
  SIDES,
  type PuzzleAsk,
  type PuzzleRef,
  type PuzzleStep,
  type SceneId,
  type Side,
} from '../strategy/puzzle.ts';
import { START_RATING, updateRating, type Rating } from './rating.ts';
import type { Tally } from './stats.ts';

/** Ce que le joueur demande : un côté, ou les deux à parts égales. */
export type Choice = Side | 'melange';
export const CHOICES: readonly Choice[] = ['melange', ...SIDES];

export const PUZZLE_MODES = [
  'classique',
  'serie',
  'jour',
  'concept',
  'faiblesses',
  'erreurs',
] as const;
export type PuzzleMode = (typeof PUZZLE_MODES)[number];

/** Une cote par côté : ce sont deux savoirs différents. */
export type PuzzleRatings = Record<Side, Rating>;
export const START_RATINGS: PuzzleRatings = { preflop: START_RATING, postflop: START_RATING };

/** Un puzzle joué, avec toutes ses décisions. */
export interface PuzzleAttempt {
  /** Un seul enregistrement par puzzle joué, complété à chaque décision. */
  id: string;
  at: number;
  mode: PuzzleMode;
  scene: SceneId;
  seed: number;
  /** Version des puzzles : la même graine y redonne le même coup. */
  version: string;
  /** Action choisie à chaque décision. */
  choices: number[];
  verdicts: Verdict[];
  difficulty: number;
  /** L'indice a été ouvert avant une réponse. */
  hint: boolean;
  /** Temps des réponses, en ms. */
  ms: number;
  /** La main a été jouée jusqu'au bout. */
  done?: boolean;
  /** Cote du côté joué, avant puis après. Absente hors du mode classique. */
  before?: Rating;
  after?: Rating;
}
export interface PuzzleRun {
  id: string;
  at: number;
  minutes: 3 | 5;
  choice: Choice;
  correct: number;
  answered: number;
}
export const RUN_MINUTES = [3, 5] as const;
/** Une série s'arrête à cette erreur. */
export const RUN_MISTAKES = 3;

export const sideOf = (scene: SceneId): Side => SCENES.find((s) => s.id === scene)!.side;

const RANK: Record<Verdict, number> = { best: 0, ok: 1, mistake: 2 };
/** Un puzzle vaut ce que vaut sa décision la plus faible. */
export const worst = (list: readonly Verdict[]): Verdict =>
  list.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'best');
export const solved = (a: Pick<PuzzleAttempt, 'verdicts'>): boolean =>
  worst(a.verdicts) !== 'mistake';

const SCORES: Record<Verdict, number> = { best: 1, ok: 0.75, mistake: 0 };
/** Part des points gardée quand l'indice a été lu. */
const WITH_HINT = 0.5;

/** Cote après un puzzle classique, toujours calculée depuis celle d'avant ce puzzle. */
export const ratingAfter = (
  before: Rating,
  a: Pick<PuzzleAttempt, 'verdicts' | 'hint' | 'difficulty' | 'at'>,
): Rating =>
  updateRating(before, a.difficulty, SCORES[worst(a.verdicts)] * (a.hint ? WITH_HINT : 1), a.at);

/** Perte de la moins mauvaise erreur, sous laquelle le niveau monte d'un cran. */
const STEPS = [0.3, 0.15, 0.08, 0.05];
/**
 * Niveau de 1 à 5. Heuristique : plus la moins mauvaise des erreurs coûte peu, plus elle ressemble à une
 * bonne réponse. Une action hésitante, à fréquences partagées, ne rend pas l'erreur plus dure à voir.
 */
export function difficultyOf(ask: PuzzleAsk): number {
  const wrong = ask.options.filter((o) => o.verdict === 'mistake').map((o) => o.loss);
  const least = wrong.length ? Math.min(...wrong) : 1;
  return 1 + STEPS.filter((s) => least < s).length;
}

/** Graines essayées, dans l'ordre, pour le puzzle d'un jour. La première qui donne un coup est retenue. */
export function* dailySeeds(day: number, choice: Choice): Generator<PuzzleRef> {
  const rng = rngFrom(`puzzle-du-jour-${day}-${choice}`);
  const side = choice === 'melange' ? SIDES[rng.int(2)] : choice;
  const scenes = RANKED.filter((s) => s.side === side);
  for (;;) yield { scene: scenes[rng.int(scenes.length)].id, seed: rng.int(2 ** 32) };
}

/** Puzzles relus pour le bilan, les erreurs à rejouer et le puzzle du jour. */
export const HISTORY = 2000;

/**
 * Puzzles ratés à leur dernier passage, le plus récent d'abord. `attempts` : du plus récent au plus ancien.
 * Un passage sans erreur mais laissé en route ne dit rien : c'est peut-être la décision ratée qui manque.
 */
export function missedPuzzles(
  attempts: readonly PuzzleAttempt[],
  version: string,
  choice: Choice,
): PuzzleAttempt[] {
  const seen = new Set<string>();
  return attempts.filter((a) => {
    if (a.version !== version || (choice !== 'melange' && sideOf(a.scene) !== choice)) return false;
    const key = `${a.scene}:${a.seed}`;
    if (seen.has(key) || (solved(a) && !a.done)) return false;
    seen.add(key);
    return !solved(a);
  });
}

export function puzzleTally(attempts: readonly PuzzleAttempt[]): Tally {
  const out: Tally = { count: attempts.length, good: 0, best: 0, mistakes: 0 };
  for (const a of attempts) {
    const verdict = worst(a.verdicts);
    if (verdict === 'mistake') out.mistakes++;
    else out.good++;
    if (verdict === 'best') out.best++;
  }
  return out;
}

export const bestRun = (runs: readonly PuzzleRun[], minutes: number): number =>
  runs.reduce((best, r) => (r.minutes === minutes ? Math.max(best, r.correct) : best), 0);

export const refOf = (p: PuzzleStep): PuzzleRef => ({ scene: p.scene, seed: p.seed });
