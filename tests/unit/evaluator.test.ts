import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  cardToString,
  fullDeck,
  parseCard,
  parseCards,
  rankOf,
  suitOf,
} from '../../src/domain/cards.ts';
import {
  bestFive,
  categoryOf,
  evaluate,
  evaluateMasks,
  tiebreakers,
} from '../../src/domain/evaluator.ts';
import { rngFrom, shuffle } from '../../src/domain/rng.ts';

const ev = (text: string) => evaluate(parseCards(text));

/**
 * Évaluateur de référence, écrit indépendamment et volontairement naïf :
 * trie les groupes de rangs d'une main de cinq cartes, puis prend le maximum sur les 21 choix.
 */
function reference5(cards: number[]): number[] {
  const ranks = cards.map(rankOf).sort((a, b) => b - a);
  const flush = new Set(cards.map(suitOf)).size === 1;
  const distinct = [...new Set(ranks)];
  let straight = -1;
  if (distinct.length === 5) {
    if (ranks[0] - ranks[4] === 4) straight = ranks[0];
    if (ranks.join() === '12,3,2,1,0') straight = 3;
  }
  const groups = distinct
    .map((r) => [ranks.filter((x) => x === r).length, r])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const shape = groups.map((g) => g[0]).join('');
  const order = groups.map((g) => g[1]);
  if (flush && straight >= 0) return [8, straight];
  if (shape === '41') return [7, ...order];
  if (shape === '32') return [6, ...order];
  if (flush) return [5, ...order];
  if (straight >= 0) return [4, straight];
  if (shape === '311') return [3, ...order];
  if (shape === '221') return [2, ...order];
  if (shape === '2111') return [1, ...order];
  return [0, ...order];
}
const compareArrays = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++)
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0);
  return 0;
};
function reference7(cards: number[]): number[] {
  let best: number[] = [-1];
  for (let i = 0; i < 7; i++)
    for (let j = i + 1; j < 7; j++) {
      const v = reference5(cards.filter((_, k) => k !== i && k !== j));
      if (compareArrays(v, best) > 0) best = v;
    }
  return best;
}
const cardSet = (n: number) =>
  fc.uniqueArray(fc.integer({ min: 0, max: 51 }), { minLength: n, maxLength: n });

describe('cartes', () => {
  it('le paquet compte 52 cartes distinctes, avec un aller-retour texte', () => {
    const deck = fullDeck();
    expect(new Set(deck).size).toBe(52);
    expect(new Set(deck.map(cardToString)).size).toBe(52);
    for (const c of deck) expect(parseCard(cardToString(c))).toBe(c);
  });
  it('refuse les cartes invalides et les doublons', () => {
    for (const bad of ['', '1s', 'Ax', 'Asd', 'A'])
      expect(() => parseCard(bad)).toThrow(RangeError);
    expect(() => parseCards('AsAs')).toThrow(/deux fois/);
    expect(() => parseCards('AsK')).toThrow(RangeError);
    expect(() => cardToString(52)).toThrow(RangeError);
  });
  it('le mélange garde les 52 cartes, dépend de la graine et reste uniforme', () => {
    const a = shuffle(fullDeck(), rngFrom('a'));
    expect([...a].sort((x, y) => x - y)).toEqual(fullDeck());
    expect(a).toEqual(shuffle(fullDeck(), rngFrom('a')));
    expect(a).not.toEqual(shuffle(fullDeck(), rngFrom('b')));
    // Chi² sur la position de l'as de pique : 51 degrés de liberté, seuil à 0,1 % = 87,97.
    const rng = rngFrom('chi2');
    const seen = new Array<number>(52).fill(0);
    const trials = 52_000;
    for (let i = 0; i < trials; i++) seen[shuffle(fullDeck(), rng).indexOf(48)]++;
    const expected = trials / 52;
    expect(seen.reduce((s, x) => s + (x - expected) ** 2 / expected, 0)).toBeLessThan(87.97);
  });
});

describe('évaluateur', () => {
  it('classe les catégories dans l’ordre', () => {
    const ladder = [
      'AsKhQd9c7s', // carte haute
      '2s2hQd9c7s', // paire
      '2s2h3d3c7s', // deux paires
      '2s2h2d9c7s', // brelan
      'As2h3d4c5s', // quinte à l'as bas
      '2s3h4d5c6s',
      'TsJhQdKcAs',
      '2s4s6s8sTs', // couleur
      '2s2h2d3c3s', // full
      '2s2h2d2c3s', // carré
      'As2s3s4s5s', // quinte flush à l'as bas
      '9hThJhQhKh',
      'ThJhQhKhAh',
    ].map(ev);
    for (let i = 1; i < ladder.length; i++) expect(ladder[i]).toBeGreaterThan(ladder[i - 1]);
    expect(ladder.map(categoryOf)).toEqual([0, 1, 2, 3, 4, 4, 4, 5, 6, 7, 8, 8, 8]);
  });

  it.each([
    ['kicker de paire', 'AsAhKd9c7s2h3d', 'AcAdQd9h7c2s3c', 1],
    ['troisième kicker', 'AsAhKdQc9s2h3d', 'AcAdKhQs8c2s3c', 1],
    ['sixième carte ignorée', 'AsAhKdQc9s8h3d', 'AcAdKhQs9c7s3c', 0],
    ['deux paires, kicker', 'KsKh8d8cAs2h3d', 'KcKd8s8hQs2s3c', 1],
    ['trois paires : la meilleure carte sert de kicker', 'KsKh8d8c5s5h6d', 'KcKd8s8h6s2s3c', 0],
    ['deux brelans font un full', '9s9h9d5c5s5hAd', '9s9h9d4c4s2hAd', 1],
    ['full aux meilleures paires', '9s9h9dKcKs5h5d', '9s9h9dQcQs5h5d', 1],
    ['carré, kicker commun', '7s7h7d7cAs2h3d', '7s7h7d7cAsKhQd', 0],
    ['la quinte à l’as bas perd contre 6 haut', 'As2h3d4c5s9hTd', '2h3d4c5s6h9hTd', -1],
    ['pas de quinte qui boucle', 'QsKhAd2c3s7h8d', 'AsAhKd9c7s2h3d', -1],
    ['couleur à cinq rangs', 'As9s7s4s2sKhKd', 'As9s7s4s3sKhKd', -1],
    ['le tableau joue', 'TsJsQsKsAs2h3d', 'TsJsQsKsAs4h5d', 0],
    ['couleur bat quinte', '2s4s6s8sTs7h9d', '6h7h8s9dTc2s3s', 1],
    ['quinte flush basse parmi une couleur', 'As2s3s4s5sKsQh', 'AsKsQs9s8s2h2d', 1],
  ])('%s', (_, a, b, sign) => {
    expect(Math.sign(ev(a) - ev(b))).toBe(sign);
  });

  it('dénombre exactement les 2 598 960 mains de cinq cartes', () => {
    const counts = new Array<number>(9).fill(0);
    const classes = new Set<number>();
    const m = [0, 0, 0, 0];
    const visit = (start: number, left: number) => {
      if (!left) {
        const v = evaluateMasks(m[0], m[1], m[2], m[3]);
        counts[v >> 20]++;
        classes.add(v);
        return;
      }
      for (let c = start; c <= 52 - left; c++) {
        m[c & 3] ^= 1 << (c >> 2);
        visit(c + 1, left - 1);
        m[c & 3] ^= 1 << (c >> 2);
      }
    };
    visit(0, 5);
    // Valeurs combinatoires classiques.
    expect(counts).toEqual([1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
    expect(classes.size).toBe(7462);
  });

  it('dénombre exactement les 133 784 560 mains de sept cartes', () => {
    const counts = new Array<number>(9).fill(0);
    const m = new Int32Array(4);
    const visit = (start: number, left: number) => {
      if (!left) {
        counts[evaluateMasks(m[0], m[1], m[2], m[3]) >> 20]++;
        return;
      }
      for (let c = start; c <= 52 - left; c++) {
        m[c & 3] ^= 1 << (c >> 2);
        visit(c + 1, left - 1);
        m[c & 3] ^= 1 << (c >> 2);
      }
    };
    visit(0, 7);
    expect(counts).toEqual([
      23294460, 58627800, 31433400, 6461620, 6180020, 4047644, 3473184, 224848, 41584,
    ]);
  });

  it('donne le même ordre que l’évaluateur de référence', async () => {
    await fc.assert(
      fc.property(cardSet(9), (cards) => {
        const board = cards.slice(0, 5);
        const a = [...board, cards[5], cards[6]];
        const b = [...board, cards[7], cards[8]];
        const [ra, rb] = [reference7(a), reference7(b)];
        expect(Math.sign(evaluate(a) - evaluate(b))).toBe(Math.sign(compareArrays(ra, rb)));
        expect([categoryOf(evaluate(a)), ...tiebreakers(evaluate(a))]).toEqual(ra);
      }),
      { numRuns: 5000 },
    );
  });

  it('ne dépend ni de l’ordre des cartes ni du nom des couleurs', async () => {
    await fc.assert(
      fc.property(cardSet(7), fc.integer({ min: 1, max: 3 }), (cards, shift) => {
        const v = evaluate(cards);
        expect(evaluate([...cards].reverse())).toBe(v);
        expect(evaluate(cards.map((c) => (c & ~3) | ((c + shift) & 3)))).toBe(v);
        const five = bestFive(cards);
        expect(five).toHaveLength(5);
        expect(evaluate(five)).toBe(v);
      }),
    );
  });

  it('refuse un nombre de cartes invalide et les doublons', () => {
    expect(() => ev('AsKsQsJs')).toThrow(RangeError);
    expect(() => evaluate([0, 0, 1, 2, 3])).toThrow(/deux fois/);
  });
});
