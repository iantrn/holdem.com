import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseCards } from '../../src/domain/cards.ts';
import {
  actsAfter,
  applyAction,
  IllegalActionError,
  legalActions,
  positionOf,
  potTotal,
  startHand,
  visibleBoard,
  type Action,
  type HandState,
  type Hole,
} from '../../src/domain/hand.ts';
import { buildPots, settle, uncalledBet } from '../../src/domain/pots.ts';
import {
  actionsOf,
  formatLine,
  parseLine,
  replay,
  validateRecord,
  type HandSetup,
} from '../../src/domain/record.ts';
import { rngFrom, shuffle } from '../../src/domain/rng.ts';

const setup = (o: Partial<HandSetup> = {}): HandSetup => {
  const stacks = o.stacks ?? [10000, 10000, 10000];
  return {
    button: 0,
    smallBlind: 50,
    bigBlind: 100,
    stacks,
    holes: stacks.map(() => null),
    board: '2c7d9hJsQc',
    ...o,
  };
};
const play = (s: HandSetup, line: string): HandState => replay(s, parseLine(s, line)).at(-1)!;

describe('déroulement des enchères', () => {
  it('à trois, le bouton parle premier préflop et la petite blinde ensuite', () => {
    const s = setup();
    expect(play(s, '').toAct).toBe(0);
    const flop = play(s, 'c c x /');
    expect(flop.street).toBe('flop');
    expect(flop.toAct).toBe(1);
    expect(potTotal(flop)).toBe(300);
    expect(visibleBoard(flop)).toHaveLength(3);
  });

  it('en tête-à-tête, le bouton poste la petite blinde, parle premier préflop et dernier ensuite', () => {
    const s = setup({ stacks: [10000, 10000] });
    const start = play(s, '');
    expect(start.streetBets).toEqual([50, 100]);
    expect(start.toAct).toBe(0);
    expect(play(s, 'c x /').toAct).toBe(1);
  });

  it('la grosse blinde garde son option', () => {
    const legal = legalActions(play(setup(), 'c c'))!;
    expect(legal).toMatchObject({ seat: 2, canCheck: true, canFold: false, callAmount: 0 });
    expect(legal.raise).toEqual({ min: 200, max: 10000 });
  });

  it('relance minimale : taille de la dernière relance complète', () => {
    const s = setup();
    expect(legalActions(play(s, ''))!.raise).toEqual({ min: 200, max: 10000 });
    expect(legalActions(play(s, 'r3'))!.raise!.min).toBe(500);
    expect(legalActions(play(s, 'r3 r10'))!.raise!.min).toBe(1700);
    expect(legalActions(play(s, 'c c x /'))!.bet).toEqual({ min: 100, max: 9900 });
  });

  it('un tapis inférieur à une relance complète ne rouvre pas les enchères', () => {
    // BTN relance à 10, SB à tapis 15 (relance courte), BB suit 15 : BTN peut suivre, pas relancer.
    const s = setup({ stacks: [10000, 1500, 10000] });
    const legal = legalActions(play(s, 'r10 r15 c'))!;
    expect(legal).toMatchObject({ seat: 0, callAmount: 500, raise: null });
    // La BB, qui n'avait pas parlé, pouvait relancer : 15 + 9.
    expect(legalActions(play(s, 'r10 r15'))!.raise!.min).toBe(2400);
  });

  it('des tapis courts cumulés rouvrent les enchères une fois la relance complète atteinte', () => {
    const s = setup({ button: 0, stacks: [10000, 10000, 10000, 10000, 1500, 2000] });
    // UTG relance à 10 (relance de 9), tapis à 15, tapis à 20 : UTG fait face à 10 de plus, soit plus de 9.
    const legal = legalActions(play(s, 'r10 r15 r20 f f c'))!;
    expect(legal.seat).toBe(3);
    expect(legal.raise!.min).toBe(2900);
  });

  it('une mise à tapis sous la grosse blinde laisse suivre ou se coucher à qui a déjà passé parole', () => {
    const s = setup({ stacks: [10000, 10000, 140] });
    const st = play(s, 'c c x / x b0.4');
    expect(st.toAct).toBe(0);
    expect(legalActions(st)!.raise!.min).toBe(140);
    const back = play(s, 'c c x / x b0.4 c');
    expect(legalActions(back)).toMatchObject({ seat: 1, callAmount: 40, raise: null });
  });

  it('pas de relance si personne ne peut répondre', () => {
    const s = setup({ stacks: [10000, 2000] });
    const legal = legalActions(play(s, 'r5 r20'))!;
    expect(legal).toMatchObject({ callAmount: 1500, raise: null, canFold: true });
  });

  it('déroule le tableau quand plus personne ne peut miser', () => {
    const s = setup({ stacks: [1000, 1000], holes: ['AsAh', 'KsKh'] });
    const end = play(s, 'r10 c');
    expect(end.status).toBe('complete');
    expect(end.street).toBe('river');
    expect(end.result!.net).toEqual([1000, -1000]);
  });

  it('une blinde qui met à tapis est gérée', () => {
    const s = setup({ stacks: [10000, 10000, 60], holes: ['3s4h', '3d4c', 'AsAh'] });
    const end = play(s, 'f c');
    expect(end.status).toBe('complete');
    // La petite blinde ne doit que 0,1 bb de plus, pas la blinde entière.
    expect(end.log.at(-1)).toMatchObject({ toCall: 10, added: 10 });
    expect(end.result!.returned).toBeNull();
    expect(end.result!.net).toEqual([0, -60, 60]);
    // Blinde de 0,3 en tête-à-tête : la petite blinde a déjà couvert, plus d'action.
    const hu = play(setup({ stacks: [10000, 30], holes: ['3s4h', 'AsAh'] }), '');
    expect(hu.result!.net).toEqual([-30, 30]);
  });

  it('signale les cartes manquantes au lieu de les inventer', () => {
    expect(play(setup({ board: '2c7d9h' }), 'c c x / x x x').status).toBe('awaiting-cards');
    const end = play(setup({ holes: ['AsAh', null, null] }), 'c c x / x x x / x x x / x x x');
    expect(end.status).toBe('complete');
    expect(end.result).toBeNull();
    expect(play(setup(), 'f f').result!.net).toEqual([0, -50, 50]);
  });

  it('refuse les actions illégales sans modifier l’état', () => {
    const s = play(setup(), '');
    const before = structuredClone(s);
    const bad: Action[] = [
      { type: 'check' },
      { type: 'bet', to: 300 },
      { type: 'raise', to: 199 },
      { type: 'raise', to: 10001 },
      { type: 'raise', to: 250.5 },
      { type: 'raise', to: NaN },
    ];
    for (const a of bad) expect(() => applyAction(s, a)).toThrow(IllegalActionError);
    expect(s).toEqual(before);
    const bigBlind = play(setup(), 'c c');
    expect(() => applyAction(bigBlind, { type: 'call' })).toThrow(IllegalActionError);
    expect(() => applyAction(bigBlind, { type: 'fold' })).toThrow(IllegalActionError);
    expect(() => applyAction(play(setup(), 'f f'), { type: 'call' })).toThrow(IllegalActionError);
  });

  it('nomme les positions', () => {
    const names = (n: number) => Array.from({ length: n }, (_, i) => positionOf(i, 0, n));
    expect(names(6)).toEqual(['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO']);
    expect(names(4)).toEqual(['BTN', 'SB', 'BB', 'CO']);
    expect(names(3)).toEqual(['BTN', 'SB', 'BB']);
    expect(names(2)).toEqual(['BTN', 'BB']);
    expect(actsAfter(0, 2, 0, 6)).toBe(true);
    expect(actsAfter(1, 2, 0, 6)).toBe(false);
    expect(actsAfter(0, 1, 0, 2)).toBe(true);
  });
});

describe('pots', () => {
  it('rend la mise non suivie', () => {
    expect(uncalledBet([500, 1200, 300])).toEqual({ seat: 1, amount: 700 });
    expect(uncalledBet([500, 500, 300])).toBeNull();
  });

  it('construit pot principal et pots annexes', () => {
    expect(buildPots([200, 500, 1000, 1000], [false, false, false, false])).toEqual([
      { amount: 800, eligible: [0, 1, 2, 3] },
      { amount: 900, eligible: [1, 2, 3] },
      { amount: 1000, eligible: [2, 3] },
    ]);
    // Les mises d'un joueur couché restent dans le pot, sans droit dessus.
    expect(buildPots([200, 350, 1000, 1000], [false, true, false, false])).toEqual([
      { amount: 800, eligible: [0, 2, 3] },
      { amount: 1750, eligible: [2, 3] },
    ]);
  });

  it('chaque pot va à la meilleure main éligible', () => {
    const r = settle([200, 500, 1000, 1000], [false, false, false, false], [9, 8, 5, 7], 0);
    expect(r.payouts).toEqual([800, 900, 0, 1000]);
  });

  it('partage, et donne l’unité indivisible à gauche du bouton', () => {
    const r = settle([101, 101, 101], [false, true, false], [4, null, 4], 0);
    expect(r.payouts).toEqual([151, 0, 152]);
    expect(settle([101, 101, 101], [false, true, false], [4, null, 4], 2).payouts).toEqual([
      152, 0, 151,
    ]);
  });

  it('partage le pot principal et attribue le pot annexe séparément', () => {
    // La place 0 (tapis court) partage avec 1 ; 1 bat 2 dans le pot annexe.
    const r = settle([300, 900, 900], [false, false, false], [9, 9, 3], 0);
    expect(r.payouts).toEqual([450, 1650, 0]);
  });

  it('joue un vrai coup à trois tapis inégaux', () => {
    const s = setup({
      stacks: [2000, 5000, 10000],
      holes: ['AsAh', 'KsKh', 'QsQh'],
      board: '2c7d9hJs3c',
    });
    const end = play(s, 'r20 r50 c');
    expect(end.result!.pots.map((p) => [p.amount, p.winners])).toEqual([
      [6000, [0]],
      [6000, [1]],
    ]);
    expect(end.result!.net).toEqual([4000, 1000, -5000]);
  });
});

describe('propriétés sur des mains aléatoires', () => {
  const arbitraryHand = fc.record({
    seats: fc.integer({ min: 2, max: 6 }),
    seed: fc.string({ minLength: 1, maxLength: 8 }),
    stacks: fc.array(fc.integer({ min: 1, max: 3000 }), { minLength: 6, maxLength: 6 }),
    button: fc.nat(5),
    choices: fc.array(fc.tuple(fc.nat(9), fc.double({ min: 0, max: 1, noNaN: true })), {
      minLength: 60,
      maxLength: 60,
    }),
  });

  it('conserve les montants, termine toujours et se rejoue à l’identique', async () => {
    await fc.assert(
      fc.property(arbitraryHand, ({ seats, seed, stacks, button, choices }) => {
        const deck = shuffle(parseDeck(), rngFrom(seed));
        const config = {
          button: button % seats,
          smallBlind: 50,
          bigBlind: 100,
          stacks: stacks.slice(0, seats),
          holes: Array.from({ length: seats }, (_, i) => [deck[2 * i], deck[2 * i + 1]] as Hole),
          runout: deck.slice(12, 17),
        };
        const total = config.stacks.reduce((a, b) => a + b, 0);
        let s = startHand(config);
        let i = 0;
        while (s.status === 'betting') {
          const legal = legalActions(s)!;
          const options: Action[] = [];
          const [c, x] = choices[i % choices.length];
          if (legal.canFold) options.push({ type: 'fold' });
          if (legal.canCheck) options.push({ type: 'check' });
          else options.push({ type: 'call' }, { type: 'call' });
          for (const type of ['bet', 'raise'] as const) {
            const r = legal[type];
            if (!r) continue;
            expect(r.min).toBeLessThanOrEqual(r.max);
            options.push({ type, to: r.min }, { type, to: r.max });
            options.push({ type, to: Math.round(r.min + x * (r.max - r.min)) });
          }
          s = applyAction(s, options[c % options.length]);
          expect(s.stacks.every((v) => v >= 0)).toBe(true);
          expect(s.stacks.reduce((a, b) => a + b, 0) + potTotal(s)).toBe(total);
          expect(++i).toBeLessThan(400);
        }
        expect(s.status).toBe('complete');
        const r = s.result!;
        expect(r.payouts.reduce((a, b) => a + b, 0)).toBe(potTotal(s));
        expect(r.net.reduce((a, b) => a + b, 0)).toBe(0);
        expect(r.payouts.every((p, k) => p >= 0 && (!s.folded[k] || p === 0))).toBe(true);
        // Nul ne gagne plus, par adversaire, que ce qu'il a engagé.
        r.net.forEach((v, k) => {
          const cap = s.contributed.reduce(
            (sum, c, j) => sum + (j === k ? 0 : Math.min(c, s.contributed[k])),
            0,
          );
          expect(v).toBeLessThanOrEqual(cap + 1);
        });
        const again = actionsOf(s).reduce(applyAction, startHand(config));
        expect(again).toEqual(s);
      }),
      { numRuns: 3000 },
    );
  });
});

const parseDeck = () => Array.from({ length: 52 }, (_, i) => i);

describe('notation et mains enregistrées', () => {
  const s = setup({ holes: ['AsKd', null, null] });
  const line = 'r2.5 f c / x b3 c / x x / b6 f';

  it('aller-retour de la notation compacte', () => {
    expect(formatLine(s, parseLine(s, line))).toBe(line);
  });
  it('refuse une notation mal formée', () => {
    expect(() => parseLine(s, 'r2.5 f c x')).toThrow(/attendu/);
    expect(() => parseLine(s, 'r2.5 / f')).toThrow(/mal placé/);
    expect(() => parseLine(s, 'z')).toThrow(/inconnue/);
    expect(() => parseLine(s, 'r1.5')).toThrow(/hors limites/);
    expect(() => parseLine(s, 'rabc')).toThrow(/Montant/);
  });

  const record = {
    schema: 1,
    id: 'x',
    createdAt: 0,
    source: 'manual',
    title: '',
    hero: 0,
    names: ['a', 'b', 'c'],
    setup: s,
    actions: parseLine(s, line),
    tags: [],
    notes: '',
  };
  it('valide une main cohérente', () => {
    expect(validateRecord(JSON.parse(JSON.stringify(record)))).toEqual(record);
  });
  it.each([
    ['version future', { schema: 2 }],
    ['place inconnue', { hero: 3 }],
    ['carte en double', { setup: { ...s, holes: ['AsKd', 'AsQd', null] } }],
    ['carte commune en double', { setup: { ...s, holes: ['2cKd', null, null] } }],
    ['tapis négatif', { setup: { ...s, stacks: [-5, 100, 100] } }],
    ['tapis non entier', { setup: { ...s, stacks: [10.5, 100, 100] } }],
    ['action illégale', { actions: [{ type: 'check' }] }],
    ['montant absent', { actions: [{ type: 'raise' }] }],
    ['action inconnue', { actions: [{ type: 'jump' }] }],
    ['origine inconnue', { source: 'web' }],
    ['noms manquants', { names: ['a'] }],
    ['montants inexacts', { setup: { ...s, stacks: [2 ** 53 - 1, 2 ** 53 - 1, 100] } }],
    ['date inutilisable', { createdAt: 1e300 }],
    [
      'actions trouées',
      { actions: Object.assign(new Array(2), { 1: { type: 'fold' } }) as unknown[] },
    ],
    ['version piégée', { schema: { toString: null } }],
    ['bouton hors table', { setup: { ...s, button: 7 } }],
  ])('refuse : %s', (_, patch) => {
    expect(() => validateRecord({ ...record, ...patch })).toThrow();
  });
  it('refuse ce qui n’est pas une main', () => {
    for (const x of [null, 3, [], 'a', {}]) expect(() => validateRecord(x)).toThrow();
  });
  it('les cartes sont lues correctement', () => {
    expect(parseCards('As Kd, 2c')).toHaveLength(3);
  });
});
