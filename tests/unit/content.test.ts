import { describe, expect, it } from 'vitest';
import { LESSON_IDS } from '../../src/content/catalog.ts';
import { LESSON_SCENE, SCENE_LESSON } from '../../src/content/concepts.ts';
import { GLOSSARY, termFor } from '../../src/content/glossary.ts';
import { COURSES, LESSONS } from '../../src/content/lessons/index.ts';
import { SCENARIOS } from '../../src/content/scenarios/index.ts';
import { lessonSteps } from '../../src/content/steps.ts';
import { lessonTitle } from '../../src/content/titles.ts';
import type { QuizQuestion } from '../../src/content/types.ts';
import { parseCards } from '../../src/domain/cards.ts';
import { potTotal, visibleBoard } from '../../src/domain/hand.ts';
import { resolveScenario } from '../../src/domain/scenario.ts';
import { chartById } from '../../src/strategy/charts.ts';
import { computeEquity } from '../../src/strategy/equity.ts';
import { isRanked, SCENES } from '../../src/strategy/puzzle.ts';
import { parseHolding, parseRange } from '../../src/strategy/ranges.ts';
import { allSpots } from '../../src/training/bank.ts';
import { GENERATED_KINDS, generateQuestion } from '../../src/training/generators.ts';

const equity = (hero: string, villain: string, board: string) => {
  const cards = parseCards(board);
  const own = parseCards(hero);
  // Les cartes du héros sont exclues de la range adverse.
  return computeEquity({
    players: [parseHolding(hero, cards), parseHolding(villain, [...cards, ...own])],
    board: cards,
    samples: 60_000,
    seed: 'contenu',
  }).equity[0];
};

describe('exercices', () => {
  it('ont des identifiants uniques et des leçons existantes', () => {
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length);
    for (const s of SCENARIOS)
      for (const l of s.lessons) expect(LESSON_IDS as readonly string[], s.id).toContain(l);
  });

  it.each(SCENARIOS.map((s) => [s.id, s] as const))('%s : cohérent', (_, s) => {
    const r = resolveScenario(s);
    expect(s.concepts.length).toBeGreaterThan(0);
    expect(s.explanation.length).toBeGreaterThan(80);
    expect(s.options.every((o) => o.why.length > 20)).toBe(true);
    const verdict = (type: string) => r.options.find((o) => o.action.type === type)?.option.verdict;
    if (r.requiredEquity === null || !s.villain) return;

    // Contrôle chiffré : la recommandation doit suivre la cote contre la range annoncée.
    const board = visibleBoard(r.state);
    const eq = equity(s.setup.holes[s.hero]!, s.villain.range, s.setup.board);
    const need = r.requiredEquity;
    const rest = r.state.stacks[s.hero] - r.toCall;
    const live = r.state.folded.filter((f) => !f).length;
    const closes =
      live === 2 &&
      (board.length === 5 ||
        r.legal.callIsAllIn ||
        rest <= 0 ||
        r.state.stacks[s.villain.seat] === 0);
    const label = `${s.id} : équité ${(eq * 100).toFixed(1)} %, nécessaire ${(need * 100).toFixed(1)} %, pot ${potTotal(r.state)}`;
    if (closes) {
      if (eq > need + 0.03) {
        expect(verdict('fold'), label).not.toBe('best');
        expect(verdict('call'), label).not.toBe('mistake');
      } else if (eq < need - 0.03) {
        expect(verdict('call'), label).toBe('mistake');
      } else {
        // Décision serrée : aucune des deux ne peut être qualifiée d'erreur.
        expect(verdict('fold'), label).not.toBe('mistake');
        expect(verdict('call'), label).not.toBe('mistake');
      }
    } else {
      if (verdict('call') === 'best') expect(eq, label).toBeGreaterThan(need - 0.08);
      if (verdict('fold') === 'best') expect(eq, label).toBeLessThan(need + 0.08);
      if (verdict('fold') === 'mistake' && verdict('call') === 'best')
        expect(eq, label).toBeGreaterThan(need);
    }
  });
});

const checkQuestion = (q: QuizQuestion, where: string) => {
  expect(q.choices.length, where).toBeGreaterThanOrEqual(2);
  expect(new Set(q.choices).size, where).toBe(q.choices.length);
  expect(q.choices[q.answer], where).toBeTruthy();
  expect(q.why.length, where).toBeGreaterThan(15);
  expect(() => parseCards((q.hole ?? '') + (q.board ?? '')), where).not.toThrow();
};

describe('leçons', () => {
  it('ont des identifiants uniques, connus, et des prérequis placés avant', () => {
    const ids = LESSONS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(COURSES.map((c) => c.id)).size).toBe(COURSES.length);
    const order = LESSON_IDS as readonly string[];
    for (const l of LESSONS) {
      expect(order).toContain(l.id);
      for (const r of l.requires)
        expect(order.indexOf(r), `${l.id} ← ${r}`).toBeLessThan(order.indexOf(l.id));
    }
  });
  it.each(LESSONS.map((l) => [l.id, l] as const))('%s : contenu valide', (_, l) => {
    expect(l.quiz.length).toBeGreaterThanOrEqual(3);
    l.quiz.forEach((q, i) => checkQuestion(q, `${l.id} quiz ${i + 1}`));
    for (const b of l.blocks) {
      if (b.type === 'check') checkQuestion(b.question, l.id);
      if (b.type === 'cards')
        expect(
          () => parseCards((b.hole ?? '') + (b.rival ?? '') + (b.board ?? '')),
          l.id,
        ).not.toThrow();
      if (b.type === 'table')
        for (const row of b.rows) expect(row, l.id).toHaveLength(b.head.length);
      if (b.type === 'range') {
        expect(b.chart ?? b.range, l.id).toBeTruthy();
        if (b.chart) expect(chartById(b.chart), `${l.id} ${b.chart}`).toBeTruthy();
        if (b.range) expect(() => parseRange(b.range!)).not.toThrow();
      }
    }
    for (const f of l.facts ?? [])
      expect(
        Math.abs(equity(f.hero, f.villain, f.board) - f.equity),
        `${l.id} : ${f.claim}`,
      ).toBeLessThanOrEqual(f.tolerance ?? 0.01);
  });
});

describe('passerelles entre leçons et puzzles', () => {
  it('chaque scénario a sa leçon, qui parle de son thème', () => {
    for (const { id, concept } of SCENES) {
      const lesson = LESSONS.find((l) => l.id === SCENE_LESSON[id]);
      expect(lesson, id).toBeDefined();
      // Deux leçons traitent leur scénario sans en porter le thème : elles sont vérifiées à la main.
      if (!['barrel', 'probe'].includes(id)) expect(lesson!.concepts, id).toContain(concept);
    }
  });

  it('chaque leçon mène à un puzzle coté, ou dit qu’aucun ne la travaille', () => {
    expect(Object.keys(LESSON_SCENE)).toEqual([...LESSON_IDS]);
    const without = LESSON_IDS.filter((id) => LESSON_SCENE[id] === null);
    expect(without).toEqual([
      'deroulement-d-une-main',
      'classement-des-mains',
      'actions-et-relances',
      'rapport-tapis-pot',
      's-adapter-aux-profils',
      'mental-et-jeu-responsable',
    ]);
    for (const scene of Object.values(LESSON_SCENE)) if (scene) expect(isRanked(scene)).toBe(true);
  });
});

describe('sigles', () => {
  const PLACES = ['UTG', 'UTG+1', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
  /** Leçon qui explique chaque sigle. */
  const TAUGHT: [marks: string[], lesson: (typeof LESSON_IDS)[number]][] = [
    [['bb'], 'deroulement-d-une-main'],
    [PLACES, 'positions'],
    [['AKs', 'AKo'], 'choisir-ses-mains'],
    [['3-bet', '4-bet'], 'sur-relancer'],
    [['SPR'], 'rapport-tapis-pot'],
    [['MDF'], 'attraper-un-bluff'],
    [['ICM'], 'theorie-des-tournois'],
  ];
  const known = new Set(TAUGHT.flatMap(([marks]) => marks));
  // Deux capitales ou plus, hors mains comme AK ou KQs.
  const marksIn = (text: string) =>
    [...text.matchAll(/(?<![\p{L}\d+])(\d-bet|bb|AK[so]|\p{Lu}{2,}(?:\+1)?)(?![\p{L}\d])/gu)]
      .map((m) => m[1])
      .filter((m) => !/^[AKQJT]{2}$/.test(m));

  it('aucun n’apparaît avant la leçon qui l’explique', () => {
    const seen: string[] = [];
    LESSONS.forEach((lesson, i) => {
      const texts = JSON.stringify([lesson.title, lesson.summary, lesson.blocks, lesson.quiz]);
      for (const mark of marksIn(texts)) {
        const taught = TAUGHT.find(([marks]) => marks.includes(mark));
        expect(taught, `${mark} dans ${lesson.id}`).toBeDefined();
        const at = LESSON_IDS.indexOf(taught![1]);
        expect(at, `${mark} dans ${lesson.id}`).toBeLessThanOrEqual(i);
        seen.push(mark);
      }
    });
    expect(new Set(seen).size).toBeGreaterThan(8);
  });

  it('les premières questions nomment chaque place en toutes lettres', () => {
    const first = [
      ...allSpots(),
      ...GENERATED_KINDS.flatMap((k) =>
        Array.from({ length: 200 }, (_, i) => generateQuestion(k, `sigle-${i}`)),
      ),
    ].filter((q) => q.difficulty === 1);
    expect(first.length).toBeGreaterThan(50);
    for (const q of first) {
      const texts = [q.title, q.prompt, q.explanation, ...q.assumptions].concat(
        q.choices.flatMap((c) => [c.label, c.why]),
        q.scenario?.villain?.why ?? [],
      );
      // « juste avant le bouton (CO) » et « la main assortie AKs » expliquent leur sigle.
      for (const text of texts)
        for (const mark of marksIn(
          text.replace(/\((UTG|HJ|CO)\)|(assortie|dépareillée) AK[so]/g, ''),
        ))
          expect(mark, `${q.id} : ${text}`).toBe('bb');
    }
  });

  it('chacun a sa définition au glossaire', () => {
    for (const mark of [...known, 'EV', 'GTO'].filter((m) => !/^AK/.test(m)))
      expect(termFor(mark), mark).toBeDefined();
  });
});

describe('catalogue des leçons', () => {
  it('toutes les leçons annoncées existent, dans le bon ordre et avec le même titre', () => {
    expect(LESSONS.map((l) => l.id)).toEqual([...LESSON_IDS]);
    for (const l of LESSONS) expect(lessonTitle(l.id)).toBe(l.title);
  });
  it('le découpage en parties ne perd aucun bloc', () => {
    for (const l of LESSONS) {
      const steps = lessonSteps(l);
      expect(steps.length, l.id).toBeGreaterThanOrEqual(1);
      expect(steps.every((s) => s.title && s.blocks.length > 0)).toBe(true);
      expect(steps.flatMap((s) => s.blocks)).toEqual(l.blocks.filter((b) => b.type !== 'title'));
    }
  });
  it('le glossaire est trié, sans doublon', () => {
    const terms = GLOSSARY.map((g) => g.term);
    expect(new Set(terms).size).toBe(terms.length);
    expect(terms).toEqual([...terms].sort((a, b) => a.localeCompare(b, 'fr')));
  });
});
