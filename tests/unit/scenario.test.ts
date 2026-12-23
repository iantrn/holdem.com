import { describe, expect, it } from 'vitest';
import { resolveScenario, type Scenario } from '../../src/domain/scenario.ts';

const base: Scenario = {
  schema: 1,
  id: 'test',
  title: 'Test',
  difficulty: 1,
  concepts: ['cote-du-pot'],
  setup: {
    button: 0,
    smallBlind: 50,
    bigBlind: 100,
    stacks: [10000, 10000, 10000],
    holes: [null, null, 'AhKh'],
    board: '2h7h9c',
  },
  hero: 2,
  line: 'r2.5 f c / x b2.75',
  villain: { seat: 0, range: '22+', why: 'x' },
  assumptions: [],
  objective: 'x',
  options: [
    { play: 'f', verdict: 'mistake', why: 'x' },
    { play: 'c', verdict: 'best', why: 'x' },
    { play: 'r9', verdict: 'ok', why: 'x' },
  ],
  explanation: 'x',
  lessons: [],
};

describe('scénarios', () => {
  it('recalcule pot, montant à suivre et cote', () => {
    const r = resolveScenario(base);
    expect(r).toMatchObject({ pot: 825, toCall: 275, position: 'BB' });
    expect(r.requiredEquity).toBe(0.25);
    expect(r.options.map((o) => o.action.type)).toEqual(['fold', 'call', 'raise']);
  });
  it('accepte une décision en début de rue', () => {
    const r = resolveScenario({
      ...base,
      line: 'r2.5 f c',
      options: [
        { play: 'x', verdict: 'best', why: 'x' },
        { play: 'b2', verdict: 'ok', why: 'x' },
      ],
    });
    expect(r.requiredEquity).toBeNull();
  });
  it('la cote ignore la part de mise que le héros ne peut pas couvrir', () => {
    // Pot de 10, mise de 50, 5 bb derrière : il paie 5 pour un pot final de 20.
    const short = resolveScenario({
      ...base,
      setup: { ...base.setup, stacks: [10000, 1000], holes: [null, 'AhKh'] },
      hero: 1,
      line: 'r5 c / x b50',
      villain: undefined,
      options: base.options.slice(0, 2),
    });
    expect(short).toMatchObject({
      pot: 6000,
      contestedPot: 1500,
      toCall: 500,
      requiredEquity: 0.25,
    });
  });
  it('tolère un séparateur final et la casse des cartes', () => {
    const options = [
      { play: 'x', verdict: 'best', why: 'x' } as const,
      { play: 'b2', verdict: 'ok', why: 'x' } as const,
    ];
    const setup = { ...base.setup, board: '2H7h9C' };
    expect(resolveScenario({ ...base, setup, line: 'r2.5 f c /', options }).toCall).toBe(0);
  });
  it.each<[string, Partial<Scenario>, RegExp]>([
    ['pas au héros de parler', { hero: 0 }, /héros de parler/],
    [
      'cartes du héros absentes',
      { setup: { ...base.setup, holes: [null, null, null] } },
      /inconnues/,
    ],
    [
      'cartes adverses révélées',
      { setup: { ...base.setup, holes: ['AsAc', null, 'AhKh'] } },
      /adverses/,
    ],
    ['collision', { setup: { ...base.setup, holes: [null, null, '2hKh'] } }, /deux fois/],
    ['tableau trop long', { setup: { ...base.setup, board: '2h7h9cAs' } }, /dépasse la rue/],
    ['tableau trop court', { setup: { ...base.setup, board: '' } }, /test/],
    ['ligne illégale', { line: 'r2.5 f c / x b0.1' }, /hors limites/],
    [
      'option illégale',
      { options: [base.options[1], { play: 'x', verdict: 'ok', why: 'x' }] },
      /impossible/,
    ],
    ['aucune réponse recommandée', { options: [base.options[0], base.options[2]] }, /recommandée/],
    ['adversaire couché', { villain: { seat: 1, range: 'AA', why: 'x' } }, /plus/],
    [
      'option de plusieurs actions',
      {
        line: 'r2.5 f c / x b2.75',
        options: [base.options[1], { play: 'c / x', verdict: 'ok', why: 'x' }],
      },
      /test/,
    ],
    [
      'option vide',
      { options: [base.options[1], { play: '', verdict: 'ok', why: 'x' }] },
      /seule action/,
    ],
    [
      'même action écrite deux fois',
      { options: [base.options[2], { play: 'r9.0', verdict: 'best', why: 'x' }] },
      /double/,
    ],
    ['thème inconnu', { concepts: ['zzz' as 'position'] }, /thème/],
    ['difficulté', { difficulty: 9 as 5 }, /difficulté/],
    ['texte manquant', { explanation: '' }, /texte/],
    ['version inconnue', { schema: 2 as 1 }, /version/],
  ])('refuse : %s', (_, patch, message) => {
    expect(() => resolveScenario({ ...base, ...patch })).toThrow(message);
  });
});
