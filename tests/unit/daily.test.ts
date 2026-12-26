import { describe, expect, it } from 'vitest';
import { dailyQuestion, questionById } from '../../src/training/bank.ts';
import {
  composeDaily,
  contentsOf,
  DAILY_LENGTH,
  stepSeeds,
  type History,
  type Step,
} from '../../src/training/daily.ts';
import type { Decision } from '../../src/training/decisions.ts';
import type { PuzzleAttempt } from '../../src/training/puzzles.ts';
import type { Attempt } from '../../src/training/stats.ts';

const DAY = 86_400_000;
const now = 20_000 * DAY;
const empty: History = {
  day: 20_000,
  now,
  due: [],
  attempts: [],
  puzzles: [],
  decisions: [],
  rating: 1000,
  firstLesson: 'lire-une-main',
  done: { question: false, puzzle: false },
};
const attempt = (questionId: string, more: Partial<Attempt> = {}): Attempt => {
  const q = questionById(questionId)!;
  return {
    at: now - DAY,
    questionId,
    kind: q.kind,
    mode: 'adaptatif',
    concepts: q.concepts,
    difficulty: q.difficulty,
    street: q.street,
    position: q.position,
    stack: q.stack,
    verdict: 'best',
    choice: 0,
    ms: 1000,
    ...more,
  };
};
const puzzle = (seed: number, more: Partial<PuzzleAttempt> = {}): PuzzleAttempt => ({
  id: `p${seed}`,
  at: now - DAY,
  mode: 'classique',
  scene: 'cbet',
  seed,
  version: 'v1',
  choices: [0],
  verdicts: ['best'],
  difficulty: 2,
  hint: false,
  ms: 1000,
  done: true,
  ...more,
});
const questions = (steps: Step[]) => steps.flatMap((s) => (s.type === 'question' ? [s.id] : []));
const DUE = [1, 2, 3, 4, 5, 6].map((i) => `gen:cote:r${i}`);

describe('séance du jour', () => {
  it('sans historique : la première leçon, puis des questions de niveau 1', () => {
    const steps = composeDaily(empty);
    expect(steps[0]).toEqual({ type: 'lecon', id: 'lire-une-main' });
    expect(steps).toHaveLength(6);
    for (const id of questions(steps)) expect(questionById(id)!.difficulty).toBe(1);
    expect(contentsOf(steps)).toEqual({
      lessons: 1,
      reviews: 0,
      puzzles: 0,
      questions: 5,
      challenge: 0,
    });
  });

  it('une leçon terminée sans autre historique : des questions et le défi du jour', () => {
    const steps = composeDaily({ ...empty, firstLesson: null });
    expect(steps).toHaveLength(DAILY_LENGTH);
    expect(contentsOf(steps)).toMatchObject({ puzzles: 0, questions: 9, challenge: 1 });
  });

  it('seulement des puzzles : les erreurs reviennent, le reste se joue en puzzles', () => {
    const steps = composeDaily({
      ...empty,
      puzzles: [puzzle(1), puzzle(2, { verdicts: ['mistake'] }), puzzle(3)],
    });
    expect(steps[0]).toEqual({
      type: 'puzzle',
      mode: 'erreurs',
      scene: 'cbet',
      seed: 2,
      version: 'v1',
    });
    expect(contentsOf(steps)).toEqual({
      lessons: 0,
      reviews: 0,
      puzzles: 9,
      questions: 0,
      challenge: 1,
    });
    expect(steps.at(-1)).toEqual({ type: 'puzzle', mode: 'jour' });
  });

  it('seulement des exercices : aucun puzzle, révisions en tête', () => {
    const steps = composeDaily({ ...empty, due: DUE, attempts: DUE.map((id) => attempt(id)) });
    expect(steps.slice(0, 3)).toEqual(
      DUE.slice(0, 3).map((id) => ({ type: 'question', id, mode: 'revision' })),
    );
    expect(contentsOf(steps)).toMatchObject({ reviews: 3, puzzles: 0, questions: 6, challenge: 1 });
    expect(steps).toHaveLength(DAILY_LENGTH);
  });

  it('tout : révisions, erreurs, point faible, puis question et puzzle du jour', () => {
    const missed = Array.from({ length: 20 }, (_, i) =>
      attempt(`gen:cote:f${i}`, { concepts: ['bluff'], verdict: 'mistake' }),
    );
    const good = Array.from({ length: 40 }, (_, i) =>
      attempt(`gen:cote:g${i}`, { concepts: ['valeur'] }),
    );
    const decisions = Array.from({ length: 30 }, (_, i): Decision => ({
      id: `d${i}`,
      at: now - 3 * DAY + i,
      source: 'puzzle',
      concept: 'tirages',
      position: 'BTN',
      street: 'flop',
      verdict: 'mistake',
      error: 'passif',
      loss: 100,
    }));
    const steps = composeDaily({
      ...empty,
      due: DUE,
      attempts: [...missed, ...good],
      puzzles: [1, 2, 3, 4, 5].map((n) => puzzle(n, { verdicts: ['mistake'] })),
      decisions,
    });
    const kinds = steps.map((s) => (s.type === 'lecon' ? s.type : s.mode));
    expect(kinds).toEqual([
      'revision',
      'revision',
      'revision',
      'erreurs',
      'erreurs',
      'faiblesses',
      'faiblesses',
      'theme',
      'theme',
      'defi',
      'jour',
    ]);
    expect(steps[5]).toMatchObject({ scene: 'semi-bluff' });
    for (const id of questions(steps.slice(7, 9)))
      expect(questionById(id)!.concepts).toContain('bluff');
  });

  it('rien ne se répète, et le défi du jour déjà fait ou dû ne revient pas', () => {
    const daily = dailyQuestion(empty.day).id;
    const known = { ...empty, attempts: [attempt(DUE[0])] };
    for (const h of [
      { ...known, due: [daily, daily] },
      { ...known, done: { question: true, puzzle: true } },
    ]) {
      const ids = questions(composeDaily(h));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.filter((id) => id === daily)).toHaveLength(h.due.length ? 1 : 0);
    }
  });

  it('la même histoire donne la même séance le même jour, une autre le lendemain', () => {
    const h = { ...empty, attempts: [attempt(DUE[0])], puzzles: [puzzle(1)] };
    expect(composeDaily(h)).toEqual(composeDaily(h));
    expect(composeDaily(h)).not.toEqual(composeDaily({ ...h, day: h.day + 1 }));
    const seeds = (day: number, at: number) => stepSeeds(day, at, 'cbet').next().value as unknown;
    expect(seeds(1, 0)).toEqual(seeds(1, 0));
    expect(seeds(1, 0)).not.toEqual(seeds(1, 1));
  });
});
