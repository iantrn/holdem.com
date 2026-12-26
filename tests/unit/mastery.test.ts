import { describe, expect, it } from 'vitest';
import { CONCEPTS } from '../../src/domain/scenario.ts';
import type { Decision } from '../../src/training/decisions.ts';
import { MASTERABLE, mastery, masteryOf } from '../../src/training/mastery.ts';
import type { Attempt } from '../../src/training/stats.ts';

/** Réponses de la plus ancienne à la plus récente : `good` justes, puis `bad` erreurs. */
const run = (good: number, bad: number, from = 0) =>
  Array.from({ length: good + bad }, (_, i) => ({
    id: `q${from + i}`,
    at: from + i,
    verdict: i < good ? ('best' as const) : ('mistake' as const),
  }));
const exercises = (list: ReturnType<typeof run>) =>
  list.map((a) => ({ ...a, questionId: a.id, concepts: ['bluff'] }) as unknown as Attempt);
const calculated = (list: ReturnType<typeof run>) =>
  list.map((a) => ({ ...a, concept: 'bluff' }) as unknown as Decision);

describe('maîtrise d’un thème', () => {
  it('ne dit rien sous vingt réponses, même parfaites ou toutes fausses', () => {
    expect(masteryOf([])).toBeNull();
    expect(masteryOf(run(19, 0))).toBeNull();
    expect(masteryOf(run(0, 19))).toBeNull();
    expect(masteryOf(run(20, 0))).toBe('acquis');
    expect(masteryOf(run(0, 20))).toBe('renforcer');
  });

  it('change d’état exactement aux bornes de l’intervalle', () => {
    // Bornes basses de Wilson : 19 sur 20 = 76,4 %, 18 sur 20 = 69,9 %, 28 sur 30 = 78,7 %, 27 sur 30 = 74,4 %.
    expect(masteryOf(run(19, 1))).toBe('acquis');
    expect(masteryOf(run(18, 2))).toBe('en-cours');
    expect(masteryOf(run(28, 2))).toBe('acquis');
    expect(masteryOf(run(27, 3))).toBe('en-cours');
    // Bornes hautes : 11 sur 20 = 74,2 %, 12 sur 20 = 78,1 %, 17 sur 30 = 72,6 %, 18 sur 30 = 75,4 %.
    expect(masteryOf(run(11, 9))).toBe('renforcer');
    expect(masteryOf(run(12, 8))).toBe('en-cours');
    expect(masteryOf(run(17, 13))).toBe('renforcer');
    expect(masteryOf(run(18, 12))).toBe('en-cours');
  });

  it('redescend quand les réponses récentes baissent, et remonte', () => {
    const solid = run(200, 0);
    expect(masteryOf(solid)).toBe('acquis');
    expect(masteryOf([...solid, ...run(0, 2, 200)])).toBe('acquis');
    expect(masteryOf([...solid, ...run(0, 3, 200)])).toBe('en-cours');
    expect(masteryOf([...solid, ...run(0, 13, 200)])).toBe('renforcer');
    expect(masteryOf([...run(0, 200), ...run(30, 0, 200)])).toBe('acquis');
  });

  it('ne compte une question refaite qu’une fois, avec sa dernière réponse', () => {
    const same = run(40, 0).map((a) => ({ ...a, id: 'q' }));
    expect(masteryOf(same)).toBeNull();
    // Vingt questions ratées puis réussies : c'est la réussite qui compte.
    expect(masteryOf([...run(0, 20), ...run(20, 0).map((a) => ({ ...a, at: a.at + 100 }))])).toBe(
      'acquis',
    );
  });

  it('juge chaque source à part et garde la plus basse', () => {
    const of = (a: ReturnType<typeof run>, d: ReturnType<typeof run>) =>
      mastery(exercises(a), calculated(d)).get('bluff');
    expect(of(run(20, 0), [])).toBe('acquis');
    expect(of(run(20, 0), run(0, 20))).toBe('renforcer');
    expect(of(run(20, 0), run(18, 2))).toBe('en-cours');
    // Dix de chaque côté ne font pas vingt.
    expect(of(run(10, 0), run(10, 0))).toBeUndefined();
    expect(of(run(20, 0), run(0, 19))).toBe('acquis');
  });

  it('ne promet pas un état aux thèmes qui n’ont que quelques questions', () => {
    expect(CONCEPTS.filter((c) => !MASTERABLE.includes(c))).toEqual(['cote-implicite', 'spr']);
  });
});
