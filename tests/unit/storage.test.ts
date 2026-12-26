import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { HandRecord } from '../../src/domain/record.ts';
import {
  eraseAll,
  exportAll,
  importAll,
  parseBackup,
  type Backup,
} from '../../src/storage/backup.ts';
import { closeDb, DB_NAME, DEFAULT_SETTINGS, type QuestionSizes } from '../../src/storage/db.ts';
import {
  addPuzzleRun,
  allDecisions,
  addRush,
  allLessonProgress,
  allPuzzleRuns,
  allTags,
  countItems,
  dueReviews,
  getChartScores,
  getCostly,
  getPuzzleRatings,
  getRating,
  getItem,
  getSettings,
  getValue,
  patchItem,
  putItem,
  recentAttempts,
  recentPuzzles,
  recordAttempt,
  recordDuel,
  saveChartScore,
  saveHand,
  saveDecisions,
  savePuzzle,
  saveSettings,
  searchItems,
  setValue,
  updateLesson,
  type CostlyHand,
} from '../../src/storage/repo.ts';
import { NO_FILTERS } from '../../src/training/bank.ts';
import { generateQuestion } from '../../src/training/generators.ts';
import type { Decision } from '../../src/training/decisions.ts';
import { START_RATINGS, type PuzzleAttempt } from '../../src/training/puzzles.ts';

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

  it('refaire une question déjà vue ne change pas la cote, quel que soit le mode', async () => {
    const q = generateQuestion('cote', 'x');
    const best = q.choices.findIndex((c) => c.verdict === 'best');
    const first = await recordAttempt(q, { choice: best, mode: 'defi', ms: 5, at: 1 });
    expect(first.known).toBe(false);
    const again = await recordAttempt(q, { choice: best, mode: 'defi', ms: 5, at: 2 });
    expect(again.known).toBe(true);
    expect(await getRating()).toEqual(first.after);
  });

  it('ouvre une base de la version 1 et garde ses réponses', async () => {
    const old = await openDB(DB_NAME, 1, {
      upgrade(d) {
        d.createObjectStore('kv');
        for (const s of ['lessons', 'hands', 'ranges', 'notes', 'sets', 'rushes', 'reviews'])
          d.createObjectStore(s, { keyPath: s === 'reviews' ? 'questionId' : 'id' });
        d.createObjectStore('attempts', { keyPath: 'id', autoIncrement: true }).createIndex(
          'at',
          'at',
        );
      },
    });
    const q = generateQuestion('cote', 'x');
    await old.add('attempts', { at: 1, questionId: q.id });
    old.close();
    const r = await recordAttempt(q, { choice: 0, mode: 'theme', ms: 5, at: 2 });
    expect(r.known).toBe(true);
    expect(await recentAttempts(10)).toHaveLength(2);
  });
});

describe('progression et réglages', () => {
  it('garde la progression entre deux ouvertures', async () => {
    await updateLesson('cote-du-pot', 5, () => ({ block: 3 }));
    await updateLesson('cote-du-pot', 9, (p) => ({
      completedAt: 9,
      bestScore: Math.max(p.bestScore ?? 0, 0.8),
    }));
    await saveSettings({ theme: 'clair' });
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
    expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, theme: 'clair' });
  });
});

const puzzle = (over: Partial<PuzzleAttempt> = {}): PuzzleAttempt => ({
  id: 'p1',
  at: DAY,
  mode: 'classique',
  scene: 'ouverture',
  seed: 4_000_000_000,
  version: 'v1',
  choices: [1],
  verdicts: ['best'],
  difficulty: 3,
  hint: false,
  ms: 1500,
  ...over,
});

describe('puzzles', () => {
  it('une main à plusieurs décisions ne compte qu’une fois dans la cote', async () => {
    const first = await savePuzzle(puzzle());
    expect(first.after!.value).toBeGreaterThan(first.before!.value);
    const second = await savePuzzle(puzzle({ choices: [1, 0], verdicts: ['best', 'mistake'] }));
    expect(second.before).toEqual(first.before);
    expect(second.after!.value).toBeLessThan(second.before!.value);
    const ratings = await getPuzzleRatings();
    expect(ratings.preflop).toEqual(second.after);
    expect(ratings.preflop.count).toBe(1);
    // L'autre côté n'a pas bougé.
    expect(ratings.postflop).toEqual(START_RATINGS.postflop);
    expect(await recentPuzzles(10)).toEqual([second]);
  });

  it('deux onglets : une main finie plus tard garde ce que l’autre onglet a gagné', async () => {
    const mine = await savePuzzle(puzzle());
    const other = await savePuzzle(puzzle({ id: 'p2', scene: 'icm', verdicts: ['best'] }));
    const end = await savePuzzle(puzzle({ choices: [1, 0], verdicts: ['best', 'mistake'] }));
    const { preflop } = await getPuzzleRatings();
    expect(preflop.count).toBe(2);
    expect(preflop.value).toBeCloseTo(other.after!.value + end.after!.value - mine.after!.value, 6);
  });

  it('seul le mode classique change la cote', async () => {
    for (const mode of ['serie', 'jour', 'concept', 'erreurs'] as const)
      expect((await savePuzzle(puzzle({ id: mode, mode }))).after).toBeUndefined();
    expect(await getPuzzleRatings()).toEqual(START_RATINGS);
  });

  it('un export puis un import redonnent puzzles, cotes et séries', async () => {
    await savePuzzle(puzzle());
    await savePuzzle(puzzle({ id: 'p2', at: 2 * DAY, scene: 'bluff', verdicts: ['mistake'] }));
    await addPuzzleRun({
      id: 's1',
      at: DAY,
      minutes: 3,
      choice: 'melange',
      correct: 4,
      answered: 7,
    });
    const text = JSON.stringify(await exportAll(new Date(0)));
    const [ratings, list, runs] = [
      await getPuzzleRatings(),
      await recentPuzzles(10),
      await allPuzzleRuns(),
    ];
    await eraseAll();
    expect(await recentPuzzles(10)).toEqual([]);
    expect(await getPuzzleRatings()).toEqual(START_RATINGS);
    await importAll(text);
    expect(await getPuzzleRatings()).toEqual(ratings);
    expect(await recentPuzzles(10)).toEqual(list);
    expect(list.map((a) => a.id)).toEqual(['p2', 'p1']);
    expect(await allPuzzleRuns()).toEqual(runs);
  });

  it('lit un export fait avant les puzzles, et refuse un puzzle invalide', async () => {
    const old = JSON.parse(JSON.stringify(await exportAll(new Date(0)))) as Backup;
    delete old.data.puzzles;
    delete old.data.puzzleRuns;
    delete old.data.cotesPuzzles;
    expect(() => parseBackup(JSON.stringify(old))).not.toThrow();
    const withData = (more: object) =>
      parseBackup(JSON.stringify({ ...old, data: { ...old.data, ...more } }));
    expect(() => withData({ puzzles: [puzzle()] })).not.toThrow();
    for (const bad of [
      puzzle({ seed: -1 }),
      puzzle({ scene: 'inconnu' as never }),
      puzzle({ verdicts: [] }),
      puzzle({ choices: [1, 2] }),
    ])
      expect(() => withData({ puzzles: [bad] })).toThrow();
    expect(() => withData({ cotesPuzzles: { preflop: { value: 'x' } } })).toThrow(
      'Les cotes des puzzles sont invalides.',
    );
  });
});

describe('décisions', () => {
  const decision = (patch: Partial<Decision> = {}): Decision => ({
    id: 'p1:1',
    at: DAY,
    source: 'puzzle',
    concept: 'bluff',
    position: 'duel-BTN',
    street: 'river',
    verdict: 'mistake',
    error: 'passif',
    loss: 125.5,
    ...patch,
  });
  it('un export puis un import les redonnent, de la plus ancienne à la plus récente', async () => {
    const list = [
      decision(),
      decision({ id: 'p1:2', at: 3 * DAY, verdict: 'best', error: null, loss: 0 }),
      decision({ id: 'm1:1', at: 2 * DAY, source: 'main', error: 'taille' }),
    ];
    await saveDecisions(list);
    const text = JSON.stringify(await exportAll(new Date(0)));
    await eraseAll();
    expect(await allDecisions()).toEqual([]);
    await importAll(text);
    expect(await allDecisions()).toEqual([list[0], list[2], list[1]]);
  });
  it('une main contre le solveur ne compte qu’une fois, et seules les plus coûteuses restent', async () => {
    const played = (seed: string, loss: number): CostlyHand => ({
      seed,
      at: DAY,
      loss,
      setup: hand(0).setup,
      hero: 0,
      actions: [{ type: 'fold' }],
      ruled: [],
      notes: [],
    });
    const mine = [decision({ id: 'm-1', source: 'main' })];
    await recordDuel(mine, played('m', 40));
    await recordDuel(mine, played('m', 40));
    expect(await allDecisions()).toEqual(mine);
    expect(await getCostly()).toHaveLength(1);
    for (let i = 0; i < 12; i++) await recordDuel([], played(`n${i}`, 10 * i));
    const kept = await getCostly();
    expect(kept).toHaveLength(10);
    expect(kept.map((h) => h.loss)).toEqual([110, 100, 90, 80, 70, 60, 50, 40, 40, 30]);
    // Une main sans erreur n'y entre pas.
    await recordDuel([], played('sans', 0));
    expect((await getCostly()).some((h) => h.seed === 'sans')).toBe(false);
    await eraseAll();
    expect(await getCostly()).toEqual([]);
  });
  it('lit un export plus ancien, et refuse une décision invalide', async () => {
    const old = JSON.parse(JSON.stringify(await exportAll(new Date(0)))) as Backup;
    delete old.data.decisions;
    expect(() => parseBackup(JSON.stringify(old))).not.toThrow();
    const read = (d: object) =>
      parseBackup(JSON.stringify({ ...old, data: { ...old.data, decisions: [d] } }));
    expect(() => read(decision())).not.toThrow();
    for (const bad of [
      { concept: 'inconnu' },
      { street: 'ante' },
      { verdict: 'best' },
      { error: null },
      { loss: -1 },
      { source: 'heuristique' },
    ])
      expect(() => read({ ...decision(), ...bad })).toThrow('decisions');
  });
});

describe('copies de chartes', () => {
  it('garde la meilleure copie de chaque charte', async () => {
    await saveChartScore('ouverture-utg', { overlap: 0.6, at: 1, version: 1 });
    await saveChartScore('ouverture-utg', { overlap: 0.9, at: 2, version: 1 });
    await saveChartScore('ouverture-utg', { overlap: 0.7, at: 3, version: 1 });
    await saveChartScore('ouverture-hj', { overlap: 0.2, at: 4, version: 1 });
    expect(await getChartScores()).toMatchObject({
      'ouverture-utg': { overlap: 0.9, at: 2 },
      'ouverture-hj': { overlap: 0.2, at: 4 },
    });
    // La charte a changé : un score plus bas remplace l'ancien.
    await saveChartScore('ouverture-utg', { overlap: 0.3, at: 5, version: 2 });
    expect(await getChartScores()).toMatchObject({ 'ouverture-utg': { overlap: 0.3 } });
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

describe('séance du jour en cours', () => {
  it('ne part pas dans l’export, et un import repart d’une séance neuve', async () => {
    await setValue('seance', { day: 1, steps: [{ type: 'lecon', id: 'a' }], results: [] });
    const file = JSON.stringify(await exportAll(new Date(0)));
    expect(file).not.toContain('seance');
    await importAll(file);
    expect(await getValue('seance')).toBeUndefined();
  });
});

describe('modification partielle', () => {
  it('garde ce qu’un autre onglet a écrit entre-temps', async () => {
    await saveHand(hand(1), 1);
    await patchItem('hands', 'h1', { notes: 'écrit dans l’onglet A' });
    await patchItem('hands', 'h1', { tags: ['onglet B'] });
    expect(await getItem('hands', 'h1')).toMatchObject({
      notes: 'écrit dans l’onglet A',
      tags: ['onglet B'],
    });
    await expect(patchItem('hands', 'absente', { tags: [] })).rejects.toThrow(/supprimé/);
  });
});

const sizes: QuestionSizes = { bets: ['33', '75', ''], raises: ['60', '60', '60'] };
const solution = {
  name: 'Q',
  mode: { type: 'complet' as const, target: 0.005 },
  seconds: 1,
  question: {
    board: 'Qs Jh 2h',
    oop: '22+',
    ip: 'AKs',
    pot: '5,5',
    stack: '97,5',
    rake: '5',
    cap: '3',
    raiser: 'en' as const,
    tree: {
      sizes: [sizes, sizes] as [QuestionSizes, QuestionSizes],
      split: false,
      allIn: false,
      donk: false,
      maxRaises: 3,
    },
  },
};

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
    await putItem('solutions', { ...common, id: 'q', ...solution });
    await saveSettings({ deck: 'deux' });
    await saveChartScore('ouverture-utg', { overlap: 0.75, at: 4, version: 1 });
  };

  it('lit un export fait avant les copies de chartes, et refuse une copie invalide', async () => {
    await fill();
    const old = JSON.parse(JSON.stringify(await exportAll(new Date(0)))) as Backup;
    old.data.chartes = { 'ouverture-utg': { overlap: 2, at: 1, version: 1 } };
    await expect(importAll(JSON.stringify(old))).rejects.toThrow(/chartes/);
    delete old.data.chartes;
    await importAll(JSON.stringify(old));
    expect(await getChartScores()).toEqual({});
  });

  it('exporte les questions au solveur sans leurs résultats, et refuse une question invalide', async () => {
    await fill();
    const item = (await getItem('solutions', 'q'))!;
    await putItem('solutions', { ...item, street: { spots: {} } as never });
    const file = JSON.parse(JSON.stringify(await exportAll(new Date(0)))) as Backup;
    expect(file.data.solutions).toEqual([item]);
    file.data.solutions![0].question.tree.maxRaises = 40;
    await expect(importAll(JSON.stringify(file))).rejects.toThrow(/solutions/);
    // Un fichier d'avant les solutions reste lisible.
    delete file.data.solutions;
    await importAll(JSON.stringify(file));
    expect(await countItems('solutions')).toBe(0);
  });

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

  it('une réponse donnée après douze jours reste exportable et importable', async () => {
    const q = generateQuestion('outs', 'x');
    await recordAttempt(q, { choice: 0, mode: 'theme', ms: 12 * DAY, at: 1 });
    const backup = await exportAll(new Date(0));
    await importAll(JSON.stringify(backup));
    // Fichiers exportés avant que la durée soit bornée.
    backup.data.attempts[0].ms = 12 * DAY;
    await importAll(JSON.stringify(backup));
    expect((await recentAttempts(1))[0].ms).toBe(1e9);
  });

  it('une clé énorme dans le fichier n’empêche pas d’enregistrer la suite', async () => {
    await fill();
    const backup = await exportAll(new Date(0));
    backup.data.attempts[0].id = 2 ** 53;
    backup.data.rushes[0].id = 2 ** 53;
    await importAll(JSON.stringify(backup));
    const q = generateQuestion('cote', 'y');
    await recordAttempt(q, { choice: 0, mode: 'theme', ms: 1, at: 2000 });
    await addRush({ at: 5, correct: 1, answered: 1 });
    expect(await recentAttempts(10)).toHaveLength(2);
  });

  it('un fichier invalide ne change rien', async () => {
    await fill();
    const before = await exportAll(new Date(0));
    const bad = structuredClone(before);
    bad.data.hands[0].actions = [{ type: 'check' }];
    const wrongRange = structuredClone(before);
    wrongRange.data.ranges[0].range = 'ZZ';
    const wrongId = structuredClone(before);
    wrongId.data.notes[0].id = 'a/b?c#d';
    const wrongSettings = structuredClone(before);
    wrongSettings.data.settings = { theme: 'rose' };
    for (const text of [
      JSON.stringify(wrongId),
      JSON.stringify(wrongSettings),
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
