import { describe, expect, it } from 'vitest';
import { parseCards } from '../../src/domain/cards.ts';
import { evaluate } from '../../src/domain/evaluator.ts';
import { rngFrom, shuffle } from '../../src/domain/rng.ts';
import { computeEquity } from '../../src/strategy/equity.ts';
import { expandRange, parseHolding, parseRange } from '../../src/strategy/ranges.ts';

const run = (
  hands: string[],
  board = '',
  options: { method?: 'exact' | 'sampled'; samples?: number; seed?: string } = {},
) => {
  const cards = parseCards(board);
  return computeEquity({
    players: hands.map((h) => parseHolding(h, cards)),
    board: cards,
    ...options,
  });
};

/** Énumération naïve, indépendante du calcul optimisé. */
function brute(hands: string[], board: string): { equity: number[]; count: number } {
  const known = parseCards(board);
  const holes = hands.map(parseCards);
  const dead = new Set([...known, ...holes.flat()]);
  const deck = Array.from({ length: 52 }, (_, i) => i).filter((c) => !dead.has(c));
  const share = hands.map(() => 0);
  let count = 0;
  const visit = (start: number, cards: number[]) => {
    if (cards.length === 5) {
      const v = holes.map((h) => evaluate([...h, ...cards]));
      const best = Math.max(...v);
      const winners = v.filter((x) => x === best).length;
      v.forEach((x, i) => (share[i] += x === best ? 1 / winners : 0));
      count++;
      return;
    }
    for (let i = start; i < deck.length; i++) visit(i + 1, [...cards, deck[i]]);
  };
  visit(0, known);
  return { equity: share.map((s) => s / count), count };
}

describe('équité exacte', () => {
  it('préflop : énumère les 1 712 304 tableaux et retrouve des valeurs publiées', () => {
    const aa = run(['AsAh', 'KsKh']);
    expect(aa.method).toBe('exact');
    expect(aa.trials).toBe(1712304);
    // AsAh contre KsKh, couleurs partagées : 82,64 % (valeur connue des calculateurs).
    expect(aa.equity[0]).toBeCloseTo(0.8264, 3);
    const flip = run(['AsKs', 'QhQd']);
    expect(flip.equity[0]).toBeCloseTo(0.4621, 3);
  });

  it('concorde avec une énumération naïve au flop, au turn et à la rivière', () => {
    const rng = rngFrom('brute');
    for (let i = 0; i < 30; i++) {
      const d = shuffle(
        Array.from({ length: 52 }, (_, c) => c),
        rng,
      );
      const text = (cs: number[]) =>
        cs.map((c) => '23456789TJQKA'[c >> 2] + 'shdc'[c & 3]).join('');
      const boardSize = [3, 4, 5][i % 3];
      const players = 2 + (i % 2);
      const hands = Array.from({ length: players }, (_, p) =>
        text(d.slice(10 + 2 * p, 12 + 2 * p)),
      );
      const board = text(d.slice(0, boardSize));
      const exact = run(hands, board, { method: 'exact' });
      const reference = brute(hands, board);
      expect(exact.trials).toBe(reference.count);
      exact.equity.forEach((e, p) => expect(e).toBeCloseTo(reference.equity[p], 12));
    }
  });

  it('range contre range : moyenne pondérée des mains individuelles', () => {
    const board = 'Ts9h4c2d';
    const dead = parseCards(board);
    const hero = expandRange(parseRange('TT, AKs:0.5'), dead);
    const villain = expandRange(parseRange('QJs, 88'), dead);
    let num = 0;
    let den = 0;
    for (let i = 0; i < hero.a.length; i++)
      for (let j = 0; j < villain.a.length; j++) {
        const cards = [hero.a[i], hero.b[i], villain.a[j], villain.b[j]];
        if (new Set(cards).size < 4) continue;
        const w = hero.weight[i] * villain.weight[j];
        const one = computeEquity({
          players: [
            { a: Uint8Array.of(cards[0]), b: Uint8Array.of(cards[1]), weight: Float64Array.of(1) },
            { a: Uint8Array.of(cards[2]), b: Uint8Array.of(cards[3]), weight: Float64Array.of(1) },
          ],
          board: dead,
        });
        num += w * one.equity[0];
        den += w;
      }
    const all = computeEquity({ players: [hero, villain], board: dead });
    expect(all.method).toBe('exact');
    expect(all.equity[0]).toBeCloseTo(num / den, 12);
    expect(all.equity[0] + all.equity[1]).toBeCloseTo(1, 12);
  });

  it('le calcul à trois joueurs et le calcul à deux concordent quand le troisième ne peut pas gagner', () => {
    const two = run(['AsAh', 'KsKh'], 'KdQc7h2d');
    const three = run(['AsAh', 'KsKh', '3c4s'], 'KdQc7h2d');
    // 3c4s retire deux cartes neutres : seules les deux derniers as aident encore les as.
    expect(two.win[0]).toBeCloseTo(2 / 44, 12);
    expect(three.win[0]).toBeCloseTo(2 / 42, 12);
    expect(three.equity[2]).toBe(0);
  });

  it('le tableau joue : partage intégral', () => {
    const r = run(['2h3d', '4c5d'], 'TsJsQsKsAs');
    expect(r).toMatchObject({ equity: [0.5, 0.5], tie: [1, 1], win: [0, 0] });
  });
});

describe('équité échantillonnée', () => {
  const cases: [string[], string][] = [
    [['AsKs', 'QhQd'], ''],
    [['AhKh', 'QsQd'], 'Jh7h2c'],
    [['JJ+, AK', '22-99, AJs-ATs, KQs'], 'Ts6d2c'],
    [['KQs, QJs', 'AA, KK, AKo:0.4'], 'Kd8d3s5c'],
    [['AsKs', 'QhQd', 'JcTc'], 'Th5s2d'],
  ];
  it.each(cases)('%j sur « %s » : dans les 4 erreurs types de la valeur exacte', (hands, board) => {
    const exact = run(hands, board, { method: 'exact' });
    const est = run(hands, board, { method: 'sampled', samples: 200_000, seed: 'fixe' });
    expect(est.method).toBe('sampled');
    est.equity.forEach((e, i) => {
      const sigma = est.margin[i] / 1.96;
      expect(Math.abs(e - exact.equity[i])).toBeLessThan(4 * sigma + 1e-12);
      // Tolérance annoncée : un demi-point à 200 000 tirages.
      expect(Math.abs(e - exact.equity[i])).toBeLessThan(0.005);
    });
  });

  it('même graine, même résultat', () => {
    const o = { method: 'sampled', samples: 5000 } as const;
    expect(run(['AA', 'KK'], '', { ...o, seed: 'a' })).toEqual(
      run(['AA', 'KK'], '', { ...o, seed: 'a' }),
    );
    expect(run(['AA', 'KK'], '', { ...o, seed: 'a' })).not.toEqual(
      run(['AA', 'KK'], '', { ...o, seed: 'b' }),
    );
  });

  it("l'intervalle à 95 % contient la valeur exacte environ 95 fois sur 100", () => {
    const exact = run(['AhKh', 'QsQd'], 'Jh7h2c').equity[0];
    let inside = 0;
    for (let i = 0; i < 400; i++) {
      const r = run(['AhKh', 'QsQd'], 'Jh7h2c', {
        method: 'sampled',
        samples: 2000,
        seed: `s${i}`,
      });
      if (Math.abs(r.equity[0] - exact) <= r.margin[0]) inside++;
    }
    expect(inside / 400).toBeGreaterThan(0.91);
    expect(inside / 400).toBeLessThan(0.985);
  });

  it('choisit seul la méthode selon le coût', () => {
    expect(run(['random', 'random']).method).toBe('sampled');
    expect(run(['random', 'random'], 'Ts9h4c2d7s').method).toBe('exact');
  });

  it('refuse les entrées impossibles', () => {
    expect(() => run(['AsKs', 'AsQd'])).toThrow();
    expect(() => run(['AsKs', 'AsQd'], '', { method: 'sampled' })).toThrow(/incompatibles/);
    expect(() => run(['AsKs'])).toThrow();
    expect(() => run(['AsKs', 'QQ'], 'Ts9h')).toThrow(/tableau/);
  });
});
