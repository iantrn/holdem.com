import { CONCEPTS } from '../domain/scenario.ts';
import { STREETS } from '../domain/hand.ts';
import { RECORD_ID, validateRecord } from '../domain/record.ts';
import { parseRange } from '../strategy/ranges.ts';
import { QUESTION_KINDS } from '../training/question.ts';
import { ERROR_KINDS, SOURCES } from '../training/decisions.ts';
import { CHOICES, PUZZLE_MODES } from '../training/puzzles.ts';
import { MODES } from '../training/stats.ts';
import { SCENES } from '../strategy/puzzle.ts';
import { MAX_MS } from './repo.ts';
import { parseCards } from '../domain/cards.ts';
import { db, DEFAULT_SETTINGS, notifyChange, STORES, type Schema } from './db.ts';

export const BACKUP_FORMAT = 'holdem-solo';
export const BACKUP_VERSION = 1;

/** Parties ajoutées après la première version : absentes des anciens fichiers. */
const LATER = ['solutions', 'puzzles', 'puzzleRuns', 'decisions'] as const;
type Later = (typeof LATER)[number];
type Data = {
  [S in Exclude<(typeof STORES)[number], 'kv' | Later>]: Schema[S]['value'][];
} & {
  puzzles?: Schema['puzzles']['value'][];
  puzzleRuns?: Schema['puzzleRuns']['value'][];
  decisions?: Schema['decisions']['value'][];
  cotesPuzzles?: unknown;
  /** Questions posées au solveur, sans leurs résultats. Absentes des anciens fichiers. */
  solutions?: Schema['solutions']['value'][];
  settings: unknown;
  rating: unknown;
  /** Copies de chartes. Absentes des fichiers exportés avant leur ajout. */
  chartes?: unknown;
};
export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  data: Data;
}

/** Sans la clé automatique : elle est propre à une base, et une clé énorme bloquerait les ajouts. */
function withoutId<T extends { id?: number }>(row: T): T {
  const copy = { ...row };
  delete copy.id;
  return copy;
}

export async function exportAll(now: Date): Promise<Backup> {
  const tx = (await db()).transaction([...STORES]);
  const [
    settings,
    rating,
    chartes,
    lessons,
    attempts,
    reviews,
    hands,
    ranges,
    notes,
    sets,
    solutions,
    rushes,
    puzzles,
    puzzleRuns,
    decisions,
    cotesPuzzles,
  ] = await Promise.all([
    tx.objectStore('kv').get('settings'),
    tx.objectStore('kv').get('rating'),
    tx.objectStore('kv').get('chartes'),
    tx.objectStore('lessons').getAll(),
    tx.objectStore('attempts').getAll(),
    tx.objectStore('reviews').getAll(),
    tx.objectStore('hands').getAll(),
    tx.objectStore('ranges').getAll(),
    tx.objectStore('notes').getAll(),
    tx.objectStore('sets').getAll(),
    tx.objectStore('solutions').getAll(),
    tx.objectStore('rushes').getAll(),
    tx.objectStore('puzzles').getAll(),
    tx.objectStore('puzzleRuns').getAll(),
    tx.objectStore('decisions').getAll(),
    tx.objectStore('kv').get('cotes-puzzles'),
  ]);
  await tx.done;
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    data: {
      settings,
      rating,
      chartes,
      lessons,
      attempts: attempts.map(withoutId),
      reviews,
      hands,
      ranges,
      notes,
      sets,
      // Les résultats pèsent des centaines de Ko chacun et se recalculent à l'ouverture.
      solutions: solutions.map((s) => ({ ...s, street: undefined })),
      rushes: rushes.map(withoutId),
      puzzles,
      puzzleRuns,
      decisions,
      cotesPuzzles,
    },
  };
}

export class BackupError extends Error {
  override name = 'BackupError';
}

type Row = Record<string, unknown>;
const isRow = (x: unknown): x is Row => typeof x === 'object' && x !== null && !Array.isArray(x);
const text = (x: unknown, max = 200): x is string => typeof x === 'string' && x.length <= max;
const time = (x: unknown): x is number => typeof x === 'number' && Math.abs(x) <= 8.64e15;
const between = (x: unknown, a: number, b: number): x is number =>
  typeof x === 'number' && x >= a && x <= b;
const listOf = (x: unknown, ok: (v: unknown) => boolean, max = 50): x is unknown[] =>
  Array.isArray(x) && x.length <= max && x.every(ok);
const oneOf = (list: readonly unknown[]) => (x: unknown) => list.includes(x);
const orNull = (ok: (x: unknown) => boolean) => (x: unknown) => x === null || ok(x);
const item = (r: Row) =>
  text(r.id) &&
  RECORD_ID.test(r.id) &&
  time(r.createdAt) &&
  time(r.updatedAt) &&
  listOf(r.tags, (t) => text(t, 50));
const verdict = oneOf(['best', 'ok', 'mistake']);

/** Copie de la bibliothèque : une adresse de l'application, et une range lisible. */
const validSource = (x: unknown): boolean => {
  if (x === undefined) return true;
  if (typeof x !== 'object' || x === null) return false;
  const { path, range } = x as Record<string, unknown>;
  return text(path) && path.startsWith('/etudier/ranges?') && validRange(range);
};

function validRange(x: unknown): boolean {
  if (!text(x, 5000)) return false;
  try {
    parseRange(x);
    return true;
  } catch {
    return false;
  }
}

const filters = (f: unknown) =>
  isRow(f) &&
  listOf(f.kinds, oneOf(QUESTION_KINDS)) &&
  listOf(f.concepts, oneOf(CONCEPTS)) &&
  listOf(f.streets, (x) => text(x, 20)) &&
  listOf(f.positions, (x) => text(x, 20)) &&
  listOf(f.stacks, oneOf(['court', 'moyen', 'profond'])) &&
  between(f.minDifficulty, 1, 5) &&
  between(f.maxDifficulty, 1, 5);

const threeTexts = (x: unknown) =>
  Array.isArray(x) && x.length === 3 && x.every((s) => text(s, 20));
const sizing = (x: unknown) => isRow(x) && threeTexts(x.bets) && threeTexts(x.raises);
function validQuestion(q: unknown): boolean {
  if (!isRow(q) || !isRow(q.tree) || !text(q.board, 20)) return false;
  try {
    parseCards(q.board);
  } catch {
    return false;
  }
  const { sizes, split, allIn, donk, maxRaises } = q.tree;
  return (
    [q.oop, q.ip].every((x) => text(x, 5000)) &&
    [q.pot, q.stack, q.rake, q.cap].every((x) => text(x, 8)) &&
    Array.isArray(sizes) &&
    sizes.length === 2 &&
    sizes.every(sizing) &&
    ['hors', 'en', 'aucun'].includes(q.raiser as string) &&
    [split, allIn, donk].every((x) => typeof x === 'boolean') &&
    between(maxRaises, 1, 4)
  );
}
const validRating = (r: unknown) =>
  isRow(r) &&
  between(r.value, 0, 5000) &&
  between(r.deviation, 1, 1000) &&
  between(r.count, 0, 1e9) &&
  time(r.at);
const solution = (r: Row) =>
  item(r) &&
  text(r.name) &&
  validQuestion(r.question) &&
  between(r.seconds, 0, 1e6) &&
  isRow(r.mode) &&
  (r.mode.type === 'seconde' ||
    (r.mode.type === 'complet' && between(r.mode.target, 0.0001, 0.05)));

const CHECKS: Record<
  Exclude<(typeof STORES)[number], 'kv' | 'hands' | 'solutions'>,
  (r: Row) => boolean
> = {
  lessons: (r) =>
    text(r.id) &&
    between(r.block, 0, 1000) &&
    orNull(time)(r.completedAt) &&
    orNull((x) => between(x, 0, 1))(r.bestScore) &&
    typeof r.bookmarked === 'boolean' &&
    time(r.updatedAt),
  attempts: (r) =>
    time(r.at) &&
    text(r.questionId) &&
    oneOf(QUESTION_KINDS)(r.kind) &&
    oneOf(MODES)(r.mode) &&
    listOf(r.concepts, oneOf(CONCEPTS)) &&
    between(r.difficulty, 1, 5) &&
    orNull(oneOf(STREETS))(r.street) &&
    orNull(oneOf(['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']))(r.position) &&
    orNull((x) => between(x, 0, 1e7))(r.stack) &&
    verdict(r.verdict) &&
    between(r.choice, 0, 20) &&
    between(r.ms, 0, Number.MAX_VALUE),
  reviews: (r) => text(r.questionId) && between(r.box, 0, 10) && time(r.due) && time(r.lastAt),
  ranges: (r) =>
    item(r) &&
    text(r.name) &&
    validRange(r.range) &&
    text(r.notes, 20_000) &&
    validSource(r.source),
  notes: (r) => item(r) && text(r.title) && text(r.body, 100_000),
  sets: (r) => item(r) && text(r.name) && filters(r.filters),
  rushes: (r) => time(r.at) && between(r.correct, 0, 1e6) && between(r.answered, 0, 1e6),
  puzzles: (r) =>
    text(r.id) &&
    time(r.at) &&
    oneOf(PUZZLE_MODES)(r.mode) &&
    oneOf(SCENES.map((s) => s.id))(r.scene) &&
    Number.isInteger(r.seed) &&
    between(r.seed, 0, 2 ** 32 - 1) &&
    text(r.version, 40) &&
    listOf(r.choices, (x) => between(x, 0, 20)) &&
    listOf(r.verdicts, verdict) &&
    r.verdicts.length > 0 &&
    r.verdicts.length === r.choices.length &&
    between(r.difficulty, 1, 5) &&
    typeof r.hint === 'boolean' &&
    between(r.ms, 0, Number.MAX_VALUE) &&
    [undefined, true, false].includes(r.done as boolean | undefined) &&
    [r.before, r.after].every((x) => x === undefined || validRating(x)),
  puzzleRuns: (r) =>
    text(r.id) &&
    time(r.at) &&
    oneOf([3, 5])(r.minutes) &&
    oneOf(CHOICES)(r.choice) &&
    between(r.correct, 0, 1e6) &&
    between(r.answered, 0, 1e6),
  decisions: (r) =>
    text(r.id) &&
    time(r.at) &&
    oneOf(SOURCES)(r.source) &&
    oneOf(CONCEPTS)(r.concept) &&
    text(r.position, 20) &&
    oneOf(STREETS)(r.street) &&
    verdict(r.verdict) &&
    // Une erreur a un sens, une bonne réponse n'en a pas.
    (r.verdict === 'mistake' ? oneOf(ERROR_KINDS)(r.error) : r.error === null) &&
    between(r.loss, 0, 1e7),
};

/** Valide tout le fichier avant d'écrire quoi que ce soit. */
export function parseBackup(source: string): Data {
  let x: unknown;
  try {
    x = JSON.parse(source);
  } catch {
    throw new BackupError("Ce fichier n'est pas un export lisible.");
  }
  if (!isRow(x) || x.format !== BACKUP_FORMAT)
    throw new BackupError("Ce fichier ne vient pas de l'export de Holdem Solo.");
  if (x.version !== BACKUP_VERSION)
    throw new BackupError("Ce fichier vient d'une version plus récente de l'application.");
  const d = x.data;
  if (!isRow(d)) throw new BackupError('Le fichier ne contient aucune donnée.');
  for (const [store, ok] of Object.entries(CHECKS)) {
    const rows = d[store] ?? (LATER.includes(store as Later) ? [] : undefined);
    if (!Array.isArray(rows)) throw new BackupError(`La partie « ${store} » manque.`);
    const bad = rows.findIndex((r) => !isRow(r) || !ok(r));
    if (bad >= 0)
      throw new BackupError(`Partie « ${store} », ligne ${bad + 1} : contenu invalide.`);
  }
  const kept: unknown = d.solutions ?? [];
  if (!Array.isArray(kept) || !kept.every((r) => isRow(r) && solution(r)))
    throw new BackupError('Partie « solutions » : contenu invalide.');
  if (!Array.isArray(d.hands)) throw new BackupError('La partie « hands » manque.');
  const hands = d.hands.map((h: unknown, i) => {
    try {
      return { ...validateRecord(h), updatedAt: isRow(h) && time(h.updatedAt) ? h.updatedAt : 0 };
    } catch (e) {
      throw new BackupError(`Partie « hands », ligne ${i + 1} : ${(e as Error).message}`);
    }
  });
  const s = d.settings;
  const settings =
    isRow(s) &&
    oneOf(['auto', 'clair', 'sombre'])(s.theme) &&
    oneOf(['quatre', 'deux'])(s.deck) &&
    oneOf(['auto', 'reduit'])(s.motion) &&
    oneOf(['normal', 'grand'])(s.textSize) &&
    oneOf(['actifs', 'inactifs', undefined])(s.shortcuts)
      ? { ...DEFAULT_SETTINGS, ...s }
      : undefined;
  const r = d.rating;
  const rating = validRating(r) ? r : undefined;
  if (s !== undefined && !settings) throw new BackupError('Les réglages sont invalides.');
  if (r !== undefined && !rating) throw new BackupError('La cote est invalide.');
  const cotes = d.cotesPuzzles;
  if (
    cotes !== undefined &&
    !(isRow(cotes) && validRating(cotes.preflop) && validRating(cotes.postflop))
  )
    throw new BackupError('Les cotes des puzzles sont invalides.');
  const c = d.chartes;
  const chartScore = (x: unknown) =>
    isRow(x) && between(x.overlap, 0, 1) && time(x.at) && between(x.version, 1, 1e6);
  if (
    c !== undefined &&
    !(isRow(c) && listOf(Object.keys(c), (k) => text(k)) && listOf(Object.values(c), chartScore))
  )
    throw new BackupError('Les copies de chartes sont invalides.');
  const data = d as unknown as Data;
  const byDate = (a: { at: number }, b: { at: number }) => a.at - b.at;
  return {
    ...data,
    attempts: data.attempts
      .map((a) => withoutId({ ...a, ms: Math.min(MAX_MS, a.ms) }))
      .sort(byDate),
    rushes: data.rushes.map(withoutId).sort(byDate),
    solutions: (kept as Schema['solutions']['value'][]).map((s) => ({ ...s, street: undefined })),
    hands,
    settings,
    rating,
  };
}

/** Remplace toutes les données par celles du fichier, en une transaction : tout ou rien. */
export async function importAll(source: string): Promise<void> {
  const data = parseBackup(source);
  const tx = (await db()).transaction([...STORES], 'readwrite');
  try {
    await Promise.all(STORES.map((s) => tx.objectStore(s).clear()));
    const kv = tx.objectStore('kv');
    if (data.settings) await kv.put(data.settings, 'settings');
    if (data.rating) await kv.put(data.rating, 'rating');
    if (data.chartes) await kv.put(data.chartes, 'chartes');
    if (data.cotesPuzzles) await kv.put(data.cotesPuzzles, 'cotes-puzzles');
    for (const store of STORES)
      if (store !== 'kv') for (const row of data[store] ?? []) await tx.objectStore(store).put(row);
    await tx.done;
  } catch (e) {
    try {
      tx.abort();
    } catch {
      // La transaction est déjà annulée.
    }
    await tx.done.catch(() => undefined);
    throw e;
  }
  notifyChange();
}

/** Efface toutes les données. Irréversible : l'interface demande confirmation. */
export async function eraseAll(): Promise<void> {
  const tx = (await db()).transaction([...STORES], 'readwrite');
  await Promise.all(STORES.map((s) => tx.objectStore(s).clear()));
  await tx.done;
  notifyChange();
}
