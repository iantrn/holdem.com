import { describe, expect, it } from 'vitest';
import { parseCards } from '../../src/domain/cards.ts';
import {
  breakdown,
  breakEvenFolds,
  evenSizing,
  hitChance,
  impliedNeeded,
  minimumDefense,
  requiredEquity,
} from '../../src/strategy/odds.ts';
import { expandRange, parseHolding, parseRange } from '../../src/strategy/ranges.ts';

describe('cotes', () => {
  it('valeurs connues', () => {
    expect(requiredEquity(10, 5)).toBe(0.25);
    expect(requiredEquity(10, 10)).toBeCloseTo(1 / 3, 12);
    expect(breakEvenFolds(10, 10)).toBe(0.5);
    expect(minimumDefense(10, 5)).toBeCloseTo(2 / 3, 12);
    expect(hitChance(9, 47, 1)).toBeCloseTo(9 / 47, 12);
    expect(hitChance(9, 47, 2)).toBeCloseTo(0.3497, 4);
    expect(hitChance(0, 46, 1)).toBe(0);
  });
  it('l’appel est neutre à l’équité seuil et au gain futur demandé', () => {
    for (const [pot, bet] of [
      [10, 3],
      [7, 14],
      [1, 1],
    ]) {
      const e = requiredEquity(pot, bet);
      expect(e * (pot + bet) - (1 - e) * bet).toBeCloseTo(0, 12);
      const more = impliedNeeded(pot, bet, 0.1);
      expect(0.1 * (pot + bet + more) - 0.9 * bet).toBeCloseTo(0, 12);
    }
    expect(impliedNeeded(10, 1, 0.5)).toBe(0);
  });
  it('la taille constante engage exactement le tapis', () => {
    const size = evenSizing(6, 97, 3);
    let pot = 6;
    let left = 97;
    for (let i = 0; i < 3; i++) {
      const bet = size * pot;
      left -= bet;
      pot += 2 * bet;
    }
    expect(left).toBeCloseTo(0, 9);
  });
  it('compte les combinaisons par famille', () => {
    const board = parseCards('Kh8h3c');
    const b = breakdown(expandRange(parseRange('KK, AK, QJs'), board), board);
    expect(b.total).toBe(3 + 12 + 4);
    expect(b.made.get('brelan-servi')).toBe(3);
    expect(b.made.get('top-paire')).toBe(12);
    expect(b.draws.get('tirage-couleur')).toBe(1);
    const one = breakdown(parseHolding('Ah5h', board), board);
    expect(one.total).toBe(1);
  });
});
