import { describe, expect, it } from 'vitest';
import { CONCEPTS, type Concept } from '../../src/domain/scenario.ts';
import { rngFrom } from '../../src/domain/rng.ts';
import {
  errorKind,
  isWeak,
  mainError,
  measure,
  MIN_DECISIONS,
  nextTarget,
  recalls,
  weaknesses,
  weekly,
  type Decision,
  type Graded,
} from '../../src/training/decisions.ts';
import { SCENES } from '../../src/strategy/puzzle.ts';

const DAY = 86_400_000;
let made = 0;
const decision = (patch: Partial<Decision> = {}): Decision => ({
  id: `d${made++}`,
  at: 0,
  source: 'puzzle',
  concept: 'cote-du-pot',
  position: 'BB',
  street: 'flop',
  verdict: 'best',
  error: null,
  loss: 0,
  ...patch,
});
const wrong = (patch: Partial<Decision> = {}) =>
  decision({ verdict: 'mistake', error: 'passif', loss: 100, ...patch });
const many = (n: number, f: () => Decision) => Array.from({ length: n }, f);

describe('sens d’une erreur', () => {
  const fold = (verdict: Graded['verdict']): Graded => ({ type: 'fold', to: 0, verdict });
  const call = (verdict: Graded['verdict']): Graded => ({ type: 'call', to: 100, verdict });
  const raise = (to: number, verdict: Graded['verdict']): Graded => ({
    type: 'raise',
    to,
    verdict,
  });
  it('compare l’action aux bonnes actions', () => {
    expect(errorKind([fold('mistake'), call('best'), raise(300, 'ok')], 0, 1)).toBe('passif');
    expect(errorKind([fold('best'), call('mistake'), raise(300, 'mistake')], 1, 0)).toBe(
      'agressif',
    );
    expect(errorKind([fold('best'), call('mistake'), raise(300, 'mistake')], 2, 0)).toBe(
      'agressif',
    );
    expect(errorKind([fold('mistake'), call('mistake'), raise(300, 'best')], 1, 2)).toBe('passif');
  });
  it('miser était juste, pas ce montant', () => {
    const options = [
      { type: 'check', to: 0, verdict: 'mistake' },
      { type: 'bet', to: 33, verdict: 'best' },
      { type: 'bet', to: 75, verdict: 'mistake' },
    ] as Graded[];
    expect(errorKind(options, 2, 1)).toBe('taille');
    expect(errorKind(options, 0, 1)).toBe('passif');
  });
  it('entre deux bonnes actions, la meilleure tranche', () => {
    expect(errorKind([fold('best'), call('mistake'), raise(300, 'ok')], 1, 0)).toBe('agressif');
    expect(errorKind([fold('ok'), call('mistake'), raise(300, 'best')], 1, 2)).toBe('passif');
  });
});

describe('points faibles', () => {
  it('rien n’est conclu sous vingt décisions, même toutes fausses', () => {
    const list = many(MIN_DECISIONS - 1, () => wrong());
    expect(weaknesses(list)).toEqual([]);
    expect(weaknesses([...list, wrong()]).map((w) => w.key)).toEqual(['cote-du-pot', 'BB', 'flop']);
  });
  it('seules les décisions comparables s’additionnent', () => {
    const list = [
      ...many(19, () => wrong({ concept: 'bluff', position: 'BB', street: 'river' })),
      ...many(19, () => wrong({ concept: 'valeur', position: 'BTN', street: 'turn' })),
    ];
    expect(weaknesses(list)).toEqual([]);
  });
  it('quelques erreurs ne font pas un point faible', () => {
    const rate = (bad: number, count: number) =>
      isWeak(measure([...many(bad, () => wrong()), ...many(count - bad, () => decision())]));
    expect(rate(3, 20)).toBe(false);
    expect(rate(6, 20)).toBe(true);
    expect(rate(10, 100)).toBe(false);
  });
  it('perte moyenne, marge et sorte d’erreur la plus fréquente', () => {
    const m = measure([
      wrong({ loss: 30, error: 'taille' }),
      wrong({ loss: 90, error: 'agressif' }),
      wrong({ loss: 60, error: 'agressif' }),
      decision(),
    ]);
    expect(m).toMatchObject({ count: 4, mistakes: 3, loss: 45 });
    expect(m.margin).toBeCloseTo((1.96 * Math.sqrt(1500)) / 2, 6);
    expect(mainError(m)).toBe('agressif');
  });
  it('le plus coûteux passe d’abord', () => {
    const list = [
      ...many(20, () => wrong({ concept: 'bluff', position: 'BB', street: 'river', loss: 10 })),
      ...many(20, () => wrong({ concept: 'valeur', position: 'BTN', street: 'turn', loss: 90 })),
    ];
    expect(weaknesses(list)[0].measure.loss).toBe(90);
    expect(weaknesses(list).at(-1)!.measure.loss).toBe(10);
  });
  it('range les décisions par semaine', () => {
    const now = 100 * DAY;
    const list = [
      wrong({ at: now }),
      decision({ at: now - 6 * DAY }),
      wrong({ at: now - 8 * DAY }),
    ];
    expect(weekly(list, now, 2).map((w) => [w.measure.count, w.measure.mistakes])).toEqual([
      [2, 1],
      [1, 1],
    ]);
  });
});

describe('rappels espacés', () => {
  it('revient après 1, 3, 7, 16 puis 35 jours, puis sort', () => {
    const list = [wrong({ at: 0 })];
    const gaps: number[] = [];
    let at = 0;
    for (;;) {
      const card = recalls(list).get('cote-du-pot');
      if (!card) break;
      gaps.push((card.due - at) / DAY);
      at = card.due;
      // Deux bonnes réponses ne suffisent pas.
      list.push(decision({ at }), decision({ at }));
      expect(recalls(list).get('cote-du-pot')!.due).toBe(at);
      list.push(decision({ at }));
    }
    expect(gaps).toEqual([1, 3, 7, 16, 35]);
  });
  it('une erreur ramène au premier palier, répondre en avance ne change rien', () => {
    const list = [wrong({ at: 0 }), ...many(3, () => decision({ at: DAY }))];
    expect(recalls(list).get('cote-du-pot')!.due).toBe(4 * DAY);
    const early = [...list, ...many(5, () => decision({ at: 2 * DAY }))];
    expect(recalls(early).get('cote-du-pot')!.due).toBe(4 * DAY);
    const again = [...early, wrong({ at: 2 * DAY })];
    expect(recalls(again).get('cote-du-pot')).toMatchObject({ box: 0, due: 3 * DAY });
  });
  it('un thème jamais raté n’a pas de rappel', () => {
    expect(recalls(many(30, () => decision())).size).toBe(0);
  });
});

describe('prochain thème', () => {
  const none = new Set<never>();
  const random = () => {
    const rng = rngFrom('faiblesses');
    return () => rng.next();
  };
  const draw = (list: Decision[], now: number, n = 60) => {
    const r = random();
    return many(n, () => decision()).map(() => nextTarget(list, now, 'melange', none, r));
  };
  it('les rappels à l’échéance et les points faibles d’abord', () => {
    const list = [
      wrong({ at: 0, concept: 'bluff' }),
      ...many(25, () => wrong({ at: 5 * DAY, concept: 'valeur' })),
      wrong({ at: 5 * DAY, concept: 'texture' }),
    ];
    const targets = draw(list, 5 * DAY);
    expect(new Set(targets.map((x) => `${x.concept} ${x.why}`))).toEqual(
      new Set(['bluff rappel', 'valeur faible']),
    );
  });
  it('à défaut, le thème raté depuis peu, puis les moins joués', () => {
    expect(new Set(draw([wrong({ at: 0 })], 1).map((x) => x.why))).toEqual(new Set(['rate']));
    const fresh = draw([decision()], 1, 400);
    expect(new Set(fresh.map((x) => x.why))).toEqual(new Set(['peu-joue']));
    expect(fresh.some((x) => x.concept === 'cote-du-pot')).toBe(false);
  });
  it('un scénario écarté n’est jamais proposé, et le côté demandé est respecté', () => {
    const r = random();
    const excluded = new Set(['bluff', 'cbet'] as const);
    for (let i = 0; i < 300; i++) {
      const x = nextTarget([wrong({ concept: 'bluff' })], 2 * DAY, 'postflop', excluded, r);
      expect(excluded.has(x.scene as 'bluff')).toBe(false);
      const scene = SCENES.find((s) => s.id === x.scene)!;
      expect(scene).toMatchObject({ side: 'postflop', concept: x.concept });
    }
  });
  it('le même thème ne revient pas tout de suite s’il y en a d’autres', () => {
    const list = [wrong({ concept: 'bluff' }), wrong({ concept: 'valeur' })];
    const r = random();
    let last: Concept | undefined;
    for (let i = 0; i < 20; i++) {
      const { concept } = nextTarget(list, 2 * DAY, 'melange', none, r, last);
      expect(CONCEPTS.includes(concept)).toBe(true);
      expect(concept).not.toBe(last);
      last = concept;
    }
  });
});
