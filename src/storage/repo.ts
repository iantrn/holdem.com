import type { Action } from '../domain/hand.ts';
import type { HandRecord, HandSetup } from '../domain/record.ts';
import type { DuelNote } from '../strategy/duel.ts';
import type { ChartScore, ChartScores } from '../training/chart-memory.ts';
import { SCORES, type Question } from '../training/question.ts';
import { START_RATING, updateRating, type Rating } from '../training/rating.ts';
import type { Decision } from '../training/decisions.ts';
import {
  ratingAfter,
  sideOf,
  START_RATINGS,
  type PuzzleAttempt,
  type PuzzleRatings,
  type PuzzleRun,
} from '../training/puzzles.ts';
import { reviewAfter, type ReviewCard } from '../training/srs.ts';
import type { Attempt, Mode } from '../training/stats.ts';
import {
  db,
  DEFAULT_SETTINGS,
  notifyChange,
  type DrillSet,
  type LessonProgress,
  type Note,
  type RushRun,
  type InterfaceKey,
  type SavedRange,
  type SavedSolution,
  type Settings,
  type StoredHand,
} from './db.ts';

/** Durée de réponse la plus longue gardée, environ onze jours. */
export const MAX_MS = 1e9;

export const newId = (): string => crypto.randomUUID();

export async function getSettings(): Promise<Settings> {
  return {
    ...DEFAULT_SETTINGS,
    ...((await (await db()).get('kv', 'settings')) as Settings | undefined),
  };
}
export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  const tx = (await db()).transaction('kv', 'readwrite');
  const current = (await tx.store.get('settings')) as Settings | undefined;
  await tx.store.put({ ...DEFAULT_SETTINGS, ...current, ...patch }, 'settings');
  await tx.done;
  notifyChange();
}

export async function getRating(): Promise<Rating> {
  return ((await (await db()).get('kv', 'rating')) as Rating | undefined) ?? START_RATING;
}

/** Enregistre une réponse, la cote et la révision dans une seule transaction. */
export async function recordAttempt(
  question: Question,
  answer: { choice: number; mode: Mode; ms: number; at: number },
): Promise<{ before: Rating; after: Rating; known: boolean; review: ReviewCard | null }> {
  const { verdict } = question.choices[answer.choice];
  const tx = (await db()).transaction(['kv', 'attempts', 'reviews'], 'readwrite');
  const attempt: Attempt = {
    at: answer.at,
    questionId: question.id,
    kind: question.kind,
    mode: answer.mode,
    concepts: question.concepts,
    difficulty: question.difficulty,
    street: question.street,
    position: question.position,
    stack: question.stack,
    verdict,
    choice: answer.choice,
    ms: Math.min(MAX_MS, Math.max(0, Math.round(answer.ms))),
  };
  const attempts = tx.objectStore('attempts');
  const known = (await attempts.index('questionId').count(question.id)) > 0;
  await attempts.add(attempt);
  const before = ((await tx.objectStore('kv').get('rating')) as Rating | undefined) ?? START_RATING;
  // Une question déjà vue ne dit plus rien du niveau : elle ne change pas la cote.
  const after = known
    ? before
    : updateRating(before, question.difficulty, SCORES[verdict], answer.at);
  await tx.objectStore('kv').put(after, 'rating');
  const reviews = tx.objectStore('reviews');
  const card = (await reviews.get(question.id)) ?? null;
  const next = reviewAfter(card, question.id, verdict, answer.at);
  if (next) await reviews.put(next);
  else if (card) await reviews.delete(question.id);
  await tx.done;
  notifyChange();
  return { before, after, known, review: next };
}

export async function dueReviews(now: number): Promise<ReviewCard[]> {
  return (await db()).getAllFromIndex('reviews', 'due', IDBKeyRange.upperBound(now));
}
export const countReviews = async (): Promise<number> => (await db()).count('reviews');
export async function dropReview(questionId: string): Promise<void> {
  await (await db()).delete('reviews', questionId);
  notifyChange();
}

/** Réponses les plus récentes d'abord. */
export async function recentAttempts(limit: number): Promise<Attempt[]> {
  const out: Attempt[] = [];
  let cursor = await (
    await db()
  )
    .transaction('attempts')
    .store.index('at')
    .openCursor(null, 'prev');
  while (cursor && out.length < limit) {
    out.push(cursor.value);
    cursor = await cursor.continue();
  }
  return out;
}
export async function attemptsSince(at: number): Promise<Attempt[]> {
  return (await db()).getAllFromIndex('attempts', 'at', IDBKeyRange.lowerBound(at));
}

export const allLessonProgress = async (): Promise<LessonProgress[]> =>
  (await db()).getAll('lessons');
export async function getLessonProgress(id: string): Promise<LessonProgress | undefined> {
  return (await db()).get('lessons', id);
}
export async function updateLesson(
  id: string,
  now: number,
  patch: (p: LessonProgress) => Partial<LessonProgress>,
): Promise<void> {
  const tx = (await db()).transaction('lessons', 'readwrite');
  const current = (await tx.store.get(id)) ?? {
    id,
    block: 0,
    completedAt: null,
    bestScore: null,
    bookmarked: false,
    updatedAt: now,
  };
  await tx.store.put({ ...current, ...patch(current), updatedAt: now });
  await tx.done;
  notifyChange();
}

export interface LibraryTypes {
  hands: StoredHand;
  ranges: SavedRange;
  notes: Note;
  sets: DrillSet;
  solutions: SavedSolution;
}
export type LibraryStore = keyof LibraryTypes;

export async function putItem<S extends LibraryStore>(
  store: S,
  item: LibraryTypes[S],
): Promise<void> {
  await (await db()).put(store, item as never);
  notifyChange();
}
/** Change quelques champs seulement : un autre onglet peut avoir modifié le reste entre-temps. */
export async function patchItem<S extends LibraryStore>(
  store: S,
  id: string,
  patch: Partial<LibraryTypes[S]>,
): Promise<void> {
  const tx = (await db()).transaction(store, 'readwrite');
  const current = await tx.store.get(id);
  if (current) await tx.store.put({ ...current, ...patch });
  await tx.done;
  if (!current) throw new Error('Cet élément a été supprimé.');
  notifyChange();
}
export async function getItem<S extends LibraryStore>(
  store: S,
  id: string,
): Promise<LibraryTypes[S] | undefined> {
  return (await (await db()).get(store, id)) as LibraryTypes[S] | undefined;
}
export async function deleteItem(store: LibraryStore, id: string): Promise<void> {
  await (await db()).delete(store, id);
  notifyChange();
}
export const countItems = async (store: LibraryStore): Promise<number> => (await db()).count(store);

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const searchable: { [S in LibraryStore]: (x: LibraryTypes[S]) => string } = {
  hands: (h) => [h.title, h.notes, h.setup.board, ...h.setup.holes, ...h.names].join(' '),
  ranges: (r) => [r.name, r.notes, r.range].join(' '),
  notes: (n) => [n.title, n.body].join(' '),
  sets: (s) => s.name,
  solutions: (s) => [s.name, s.question.board].join(' '),
};

export interface Page<T> {
  items: T[];
  /** Vrai s'il reste des éléments après cette page. */
  more: boolean;
}

/** Recherche du plus récent au plus ancien, par curseur : la mémoire ne dépend que de la page. */
export async function searchItems<S extends LibraryStore>(
  store: S,
  { text = '', tag = '', limit = 30 }: { text?: string; tag?: string; limit?: number },
): Promise<Page<LibraryTypes[S]>> {
  const words = plain(text).split(/\s+/).filter(Boolean);
  const items: LibraryTypes[S][] = [];
  let cursor = await (
    await db()
  )
    .transaction(store)
    .store.index('createdAt' as never)
    .openCursor(null, 'prev');
  while (cursor) {
    const item = cursor.value as LibraryTypes[S];
    const haystack = words.length ? plain(searchable[store](item) + ' ' + item.tags.join(' ')) : '';
    if ((!tag || item.tags.includes(tag)) && words.every((w) => haystack.includes(w))) {
      if (items.length === limit) return { items, more: true };
      items.push(item);
    }
    cursor = await cursor.continue();
  }
  return { items, more: false };
}

export async function allTags(store: LibraryStore): Promise<string[]> {
  const tags = new Set<string>();
  let cursor = await (await db()).transaction(store).store.openCursor();
  while (cursor) {
    cursor.value.tags.forEach((t) => tags.add(t));
    cursor = await cursor.continue();
  }
  return [...tags].sort((a, b) => a.localeCompare(b, 'fr'));
}

export const saveHand = (record: HandRecord, now: number): Promise<void> =>
  putItem('hands', { ...record, updatedAt: now });

export async function addRush(run: RushRun): Promise<void> {
  await (await db()).add('rushes', run);
  notifyChange();
}
export async function allRushes(): Promise<RushRun[]> {
  return (await db()).getAllFromIndex('rushes', 'at');
}

/** Meilleure copie de mémoire de chaque charte. */
export async function getChartScores(): Promise<ChartScores> {
  return ((await (await db()).get('kv', 'chartes')) as ChartScores | undefined) ?? {};
}
export async function saveChartScore(id: string, score: ChartScore): Promise<void> {
  const tx = (await db()).transaction('kv', 'readwrite');
  const scores = ((await tx.store.get('chartes')) as ChartScores | undefined) ?? {};
  const old = scores[id];
  if (old?.version !== score.version || old.overlap < score.overlap)
    await tx.store.put({ ...scores, [id]: score }, 'chartes');
  await tx.done;
  notifyChange();
}

/** Petites données d'interface sans index : partie en cours, derniers réglages de table. */
export async function getValue<T>(key: InterfaceKey): Promise<T | undefined> {
  return (await (await db()).get('kv', key)) as T | undefined;
}
export async function setValue(key: InterfaceKey, value: unknown): Promise<void> {
  const store = await db();
  await (value === undefined ? store.delete('kv', key) : store.put('kv', value, key));
  notifyChange();
}

export async function getPuzzleRatings(): Promise<PuzzleRatings> {
  const kept = (await (await db()).get('kv', 'cotes-puzzles')) as PuzzleRatings | undefined;
  return kept ?? START_RATINGS;
}

/**
 * Enregistre un puzzle après chacune de ses décisions, sous le même `id`. En mode classique, la cote se
 * recalcule depuis celle d'avant le puzzle : une main à trois décisions ne compte qu'une fois. Ce qu'un
 * autre onglet a gagné ou perdu entre-temps reste compté.
 */
export async function savePuzzle(attempt: PuzzleAttempt): Promise<PuzzleAttempt> {
  const tx = (await db()).transaction(['kv', 'puzzles'], 'readwrite');
  const kv = tx.objectStore('kv');
  const puzzles = tx.objectStore('puzzles');
  let kept = { ...attempt, ms: Math.min(MAX_MS, Math.max(0, Math.round(attempt.ms))) };
  if (attempt.mode === 'classique') {
    const ratings = ((await kv.get('cotes-puzzles')) as PuzzleRatings | undefined) ?? START_RATINGS;
    const side = sideOf(attempt.scene);
    const old = await puzzles.get(attempt.id);
    const before = old?.before ?? ratings[side];
    const after = ratingAfter(before, attempt);
    kept = { ...kept, before, after };
    const now = ratings[side];
    // `count` avance d'un à chaque puzzle : un autre a été joué depuis si la cote n'est plus celle d'alors.
    const rating =
      old?.after && old.after.count !== now.count
        ? { ...now, value: now.value + after.value - old.after.value }
        : after;
    await kv.put({ ...ratings, [side]: rating }, 'cotes-puzzles');
  }
  await puzzles.put(kept);
  await tx.done;
  notifyChange();
  return kept;
}

/** Puzzles joués, du plus récent au plus ancien. */
export async function recentPuzzles(limit: number): Promise<PuzzleAttempt[]> {
  const out: PuzzleAttempt[] = [];
  let cursor = await (await db()).transaction('puzzles').store.index('at').openCursor(null, 'prev');
  while (cursor && out.length < limit) {
    out.push(cursor.value);
    cursor = await cursor.continue();
  }
  return out;
}

/** Décisions gardées pour les points faibles, de la plus ancienne à la plus récente. */
export const allDecisions = async (): Promise<Decision[]> =>
  (await db()).getAllFromIndex('decisions', 'at');
export async function saveDecisions(list: readonly Decision[]): Promise<void> {
  const tx = (await db()).transaction('decisions', 'readwrite');
  await Promise.all(list.map((d) => tx.store.put(d)));
  await tx.done;
  notifyChange();
}

/** Main contre le solveur, gardée tant qu'elle est parmi les plus coûteuses. */
export interface CostlyHand {
  seed: string;
  at: number;
  /** Perte d'EV des décisions sûres, en centièmes de grosse blinde. Zéro : aucune erreur, main non gardée. */
  loss: number;
  setup: HandSetup;
  hero: number;
  actions: Action[];
  notes: DuelNote[];
  /** Actions du bot jouées par heuristique. */
  ruled: number[];
}
const MOST_COSTLY = 10;
export const getCostly = async (): Promise<CostlyHand[]> =>
  (await getValue<CostlyHand[]>('duels')) ?? [];
/** Garde les décisions d'une main contre le solveur. Deux appels pour la même main n'en font qu'un. */
export async function recordDuel(list: readonly Decision[], hand: CostlyHand): Promise<void> {
  const tx = (await db()).transaction(['decisions', 'kv'], 'readwrite');
  const kv = tx.objectStore('kv');
  const old = ((await kv.get('duels')) as CostlyHand[] | undefined) ?? [];
  const next = [...old.filter((h) => h.seed !== hand.seed), ...(hand.loss > 0 ? [hand] : [])]
    .sort((a, b) => b.loss - a.loss)
    .slice(0, MOST_COSTLY);
  await Promise.all([
    ...list.map((d) => tx.objectStore('decisions').put(d)),
    kv.put(next, 'duels'),
  ]);
  await tx.done;
  notifyChange();
}

export async function addPuzzleRun(run: PuzzleRun): Promise<void> {
  await (await db()).put('puzzleRuns', run);
  notifyChange();
}
export const allPuzzleRuns = async (): Promise<PuzzleRun[]> =>
  (await db()).getAllFromIndex('puzzleRuns', 'at');
