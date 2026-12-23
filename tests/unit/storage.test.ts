import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { HandRecord } from '../../src/domain/record.ts';
import { eraseAll, exportAll, importAll, parseBackup } from '../../src/storage/backup.ts';
import { closeDb, DEFAULT_SETTINGS } from '../../src/storage/db.ts';
import {
  addRush,
  allLessonProgress,
  allTags,
  countItems,
  dueReviews,
  getRating,
  getSettings,
  putItem,
  recentAttempts,
  recordAttempt,
  saveHand,
  saveSettings,
  searchItems,
  updateLesson,
} from '../../src/storage/repo.ts';
import { NO_FILTERS } from '../../src/training/bank.ts';
import { generateQuestion } from '../../src/training/generators.ts';

const DAY = 86_400_000;
const hand = (i: number): HandRecord => ({
  schema: 1,
  id: `h${i}`,
  createdAt: i,
  source: 'manual',
  title: i % 2 ? `Main ${i} Élan` : `Main ${i}`,
  hero: 0,
  names: ['Vous', 'Bot'],
  setup: {
    button: 0,
    smallBlind: 50,
    bigBlind: 100,
    stacks: [10000, 10000],
    holes: ['AsKd', null],
    board: '',
  },
  actions: [{ type: 'fold' }],
  tags: i % 3 ? [] : ['à revoir'],
  notes: '',
});

beforeEach(async () => {
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

describe('réponses, cote et révisions', () => {
  it('une erreur est enregistrée, baisse la cote et revient le lendemain', async () => {
    const q = generateQuestion('cote', 'x');
    const wrong = q.choices.findIndex((c) => c.verdict === 'mistake');
    const right = q.choices.findIndex((c) => c.verdict === 'best');
    const r = await recordAttempt(q, { choice: wrong, mode: 'theme', ms: 1234.6, at: 1000 });
    expect(r.after.value).toBeLessThan(r.before.value);
    expect(await dueReviews(1000)).toEqual([]);
    expect((await dueReviews(1000 + DAY)).map((c) => c.questionId)).toEqual([q.id]);
    const value = (await getRating()).value;
    await recordAttempt(q, { choice: right, mode: 'revision', ms: 10, at: 1000 + DAY });
    expect((await getRating()).value).toBe(value);
    expect(await dueReviews(1000 + 2 * DAY)).toEqual([]);
    expect((await recentAttempts(10)).map((a) => a.verdict)).toEqual(['best', 'mistake']);
  });
});

describe('progression et réglages', () => {
  it('garde la progression entre deux ouvertures', async () => {
    await updateLesson('cote-du-pot', 5, () => ({ block: 3 }));
    await updateLesson('cote-du-pot', 9, (p) => ({
      completedAt: 9,
      bestScore: Math.max(p.bestScore ?? 0, 0.8),
    }));
    await saveSettings({ theme: 'sombre' });
    await closeDb();
    expect(await allLessonProgress()).toEqual([
      {
        id: 'cote-du-pot',
        block: 3,
        completedAt: 9,
        bestScore: 0.8,
        bookmarked: false,
        updatedAt: 9,
      },
    ]);
    expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, theme: 'sombre' });
  });
});

describe('bibliothèque', () => {
  it('cherche sans tenir compte des accents, filtre par étiquette et pagine', async () => {
    for (let i = 0; i < 70; i++) await saveHand(hand(i), i);
    const page = await searchItems('hands', { limit: 30 });
    expect(page.items).toHaveLength(30);
    expect(page.items[0].id).toBe('h69');
    expect(page.more).toBe(true);
    expect((await searchItems('hands', { text: 'elan 41' })).items.map((h) => h.id)).toEqual([
      'h41',
    ]);
    expect((await searchItems('hands', { tag: 'à revoir', limit: 100 })).items).toHaveLength(24);
    expect(await allTags('hands')).toEqual(['à revoir']);
  });
});

describe('export, import et suppression', () => {
  const fill = async () => {
    const q = generateQuestion('outs', 'x');
    await recordAttempt(q, { choice: 0, mode: 'theme', ms: 10, at: 1000 });
    await updateLesson('cote-du-pot', 5, () => ({ bookmarked: true }));
    await saveHand(hand(1), 1);
    const common = { tags: ['t'], createdAt: 1, updatedAt: 1 };
    await putItem('ranges', { ...common, id: 'r', name: 'R', range: '22+, AKs:0.5', notes: '' });
    await putItem('notes', { ...common, id: 'n', title: 'N', body: 'texte' });
    await putItem('sets', { ...common, id: 's', name: 'S', filters: NO_FILTERS });
    await addRush({ at: 3, correct: 4, answered: 6 });
    await saveSettings({ deck: 'deux' });
  };

  it('un export puis un import redonnent exactement les mêmes données', async () => {
    await fill();
    const before = await exportAll(new Date(0));
    const text = JSON.stringify(before);
    await eraseAll();
    expect(await countItems('hands')).toBe(0);
    expect((await exportAll(new Date(0))).data.attempts).toEqual([]);
    await importAll(text);
    expect(JSON.parse(JSON.stringify(await exportAll(new Date(0))))).toEqual(JSON.parse(text));
  });

  it('un fichier invalide ne change rien', async () => {
    await fill();
    const before = await exportAll(new Date(0));
    const bad = structuredClone(before);
    bad.data.hands[0].actions = [{ type: 'check' }];
    const wrongRange = structuredClone(before);
    wrongRange.data.ranges[0].range = 'ZZ';
    for (const text of [
      'pas du json',
      '{}',
      JSON.stringify({ ...before, version: 9 }),
      JSON.stringify({ ...before, data: {} }),
      JSON.stringify(bad),
      JSON.stringify(wrongRange),
    ])
      await expect(importAll(text)).rejects.toThrow();
    expect(await exportAll(new Date(0))).toEqual(before);
    expect(() => parseBackup(JSON.stringify(before))).not.toThrow();
  });
});
