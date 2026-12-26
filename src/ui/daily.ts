import { LESSONS } from '../content/lessons/index.ts';
import {
  allDecisions,
  allLessonProgress,
  dueReviews,
  getRating,
  getValue,
  recentAttempts,
  recentPuzzles,
} from '../storage/repo.ts';
import { dailyQuestion, dayNumber } from '../training/bank.ts';
import { composeDaily, contentsOf, type DailySession, type Step } from '../training/daily.ts';
import { now } from './clock.ts';
import { plural } from './i18n.ts';

const SESSION = 'seance';
/** Réponses et puzzles relus pour composer la séance. */
const RECENT = 300;

const dayOf = (ms: number) => dayNumber(ms, new Date(ms).getTimezoneOffset());
export const today = (): number => dayOf(now());

/** Séance d'aujourd'hui : celle déjà commencée, sinon celle que donne l'historique. */
export async function loadDaily(): Promise<DailySession> {
  const day = today();
  const [kept, lessons] = await Promise.all([getValue<DailySession>(SESSION), allLessonProgress()]);
  const read = (id: string) => lessons.some((l) => l.id === id && l.completedAt);
  if (kept?.day === day) return skipRead(kept, read);
  const [due, attempts, puzzles, decisions, rating] = await Promise.all([
    dueReviews(now()),
    recentAttempts(RECENT),
    recentPuzzles(RECENT),
    allDecisions(),
    getRating(),
  ]);
  const steps = composeDaily({
    day,
    now: now(),
    due: due.map((c) => c.questionId),
    attempts,
    puzzles,
    decisions,
    rating: rating.value,
    firstLesson: lessons.some((l) => l.completedAt) ? null : LESSONS[0].id,
    done: {
      question: attempts.some(
        (a) => a.mode === 'defi' && a.questionId === dailyQuestion(day).id && dayOf(a.at) === day,
      ),
      puzzle: puzzles.some((p) => p.mode === 'jour' && dayOf(p.at) === day),
    },
  });
  return { day, steps, results: [] };
}

/** Une leçon terminée entre-temps compte comme faite. */
function skipRead(s: DailySession, read: (id: string) => boolean): DailySession {
  const next = s.steps[s.results.length];
  return next?.type === 'lecon' && read(next.id)
    ? { ...s, results: [...s.results, { verdict: 'best' }] }
    : s;
}

/** « 3 révisions, 5 puzzles, 1 défi ». */
export function contentsText(steps: readonly Step[]): string {
  const c = contentsOf(steps);
  return [
    [c.lessons, plural(c.lessons, '{n} leçon', '{n} leçons')] as const,
    [c.reviews, plural(c.reviews, '{n} révision', '{n} révisions')] as const,
    [c.puzzles, plural(c.puzzles, '{n} puzzle', '{n} puzzles')] as const,
    [c.questions, plural(c.questions, '{n} question', '{n} questions')] as const,
    [c.challenge, plural(c.challenge, '{n} défi', '{n} défis')] as const,
  ]
    .flatMap(([n, text]) => (n ? [text] : []))
    .join(', ');
}
