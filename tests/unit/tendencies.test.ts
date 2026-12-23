import { describe, expect, it } from 'vitest';
import { allSpots, questionById } from '../../src/training/bank.ts';
import { generateQuestion } from '../../src/training/generators.ts';
import type { Question } from '../../src/training/question.ts';
import type { Attempt } from '../../src/training/stats.ts';
import { marked, tendencies, TENDENCIES, traps } from '../../src/training/tendencies.ts';

const attempt = (q: Question, choice: number, over: Partial<Attempt> = {}): Attempt => ({
  at: 1,
  questionId: q.id,
  kind: q.kind,
  mode: 'theme',
  concepts: q.concepts,
  difficulty: q.difficulty,
  street: q.street,
  position: q.position,
  stack: q.stack,
  verdict: q.choices[choice]?.verdict ?? 'mistake',
  choice,
  ms: 1,
  ...over,
});
const choose = (q: Question, action: string) => q.choices.findIndex((c) => c.action === action);
const spot = (test: (q: Question) => boolean) => allSpots().find(test)!;
const all = (count: number, errors: number) => ({ count, errors });

describe('sens des erreurs', () => {
  it('connaît l’action de chaque choix de décision, et d’aucun autre', () => {
    for (const q of allSpots()) expect(q.choices.every((c) => c.action)).toBe(true);
    for (const kind of ['preflop', 'tapis-court'] as const)
      expect(generateQuestion(kind, 'x').choices.every((c) => c.action)).toBe(true);
    expect(generateQuestion('cote', 'x').choices.some((c) => c.action)).toBe(false);
  });

  it('range chaque erreur d’action dans une seule tendance', () => {
    for (const q of allSpots()) {
      const possible = traps(q);
      q.choices.forEach((c, i) => {
        const found = TENDENCIES.filter((k) => possible[k].includes(i));
        if (c.verdict !== 'mistake') expect(found, q.id).toEqual([]);
        else expect(found.length, `${q.id} ${c.label}`).toBeLessThanOrEqual(1);
      });
    }
  });

  it('compte l’erreur commise sur les occasions de la commettre', () => {
    const call = spot((q) => traps(q).coucher.length > 0);
    const fold = spot((q) => traps(q).suivre.length > 0);
    const good = (q: Question) => q.choices.findIndex((c) => c.verdict === 'best');
    const list = [
      attempt(call, choose(call, 'fold')),
      attempt(call, choose(call, 'fold')),
      attempt(call, good(call)),
      attempt(fold, choose(fold, 'call')),
      attempt(fold, good(fold)),
    ];
    const t = tendencies(list, questionById);
    expect(t.coucher).toEqual(all(3, 2));
    expect(t.suivre).toEqual(all(2, 1));
  });

  it('ignore les questions sans action, disparues, ou dont le verdict a changé', () => {
    const odds = generateQuestion('cote', 'x');
    const call = spot((q) => traps(q).coucher.length > 0);
    const i = choose(call, 'fold');
    const list = [
      attempt(odds, 0),
      attempt(call, i, { questionId: 'spot:disparu' }),
      attempt(call, i, { verdict: 'best' }),
      attempt(call, 19, { verdict: 'mistake' }),
    ].map((a, n) => ({ ...a, id: n }));
    expect(Object.values(tendencies(list, questionById))).toEqual(TENDENCIES.map(() => all(0, 0)));
  });

  it('ne met une tendance en avant que si tout son intervalle dépasse la moyenne', () => {
    const base = { suivre: all(40, 4), passif: all(40, 4), agressif: all(40, 4) };
    expect(marked({ ...base, coucher: all(40, 24) })).toEqual(['coucher']);
    expect(marked({ ...base, coucher: all(40, 5) })).toEqual([]);
    // 100 % d'erreurs, mais neuf occasions seulement.
    expect(marked({ ...base, coucher: all(9, 9) })).toEqual([]);
    expect(
      marked({ coucher: all(0, 0), suivre: all(0, 0), passif: all(0, 0), agressif: all(0, 0) }),
    ).toEqual([]);
  });
});
