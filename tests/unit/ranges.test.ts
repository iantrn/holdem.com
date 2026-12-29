import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseCards } from '../../src/domain/cards.ts';
import {
  cellCombos,
  cellIndex,
  cellInfo,
  cellName,
  cellOfCards,
  countCombos,
  expandRange,
  formatRange,
  fullRange,
  parseHolding,
  parseRange,
  rangeShare,
} from '../../src/strategy/ranges.ts';

const names = (text: string) =>
  parseRange(text)
    .map((w, i) => (w ? cellName(i) : ''))
    .filter(Boolean)
    .sort();

describe('grille', () => {
  it('couvre 169 mains et 1 326 combinaisons', () => {
    const all = Array.from({ length: 169 }, (_, i) => i);
    expect(new Set(all.map(cellName)).size).toBe(169);
    expect(all.reduce((s, i) => s + cellCombos(i), 0)).toBe(1326);
    for (const i of all) {
      const { high, low, suited } = cellInfo(i);
      expect(cellIndex(high, low, suited)).toBe(i);
    }
    expect(cellName(0)).toBe('AA');
    expect(cellName(1)).toBe('AKs');
    expect(cellName(13)).toBe('AKo');
  });
  it('classe les cartes', () => {
    const cell = (t: string) => cellName(cellOfCards(...(parseCards(t) as [number, number])));
    expect(['AsKs', 'KdAc', '7h7d'].map(cell)).toEqual(['AKs', 'AKo', '77']);
  });
});

describe('syntaxe des ranges', () => {
  it.each([
    ['QQ+', ['AA', 'KK', 'QQ']],
    ['77-99', ['77', '88', '99']],
    ['99-77', ['77', '88', '99']],
    ['AJs+', ['AJs', 'AKs', 'AQs']],
    ['T8s+', ['T8s', 'T9s']],
    ['A5s-A3s', ['A3s', 'A4s', 'A5s']],
    ['AK', ['AKo', 'AKs']],
    ['T9s-87s', ['87s', '98s', 'T9s']],
    ['kqO, 10 9s', null],
    ['kqo', ['KQo']],
    ['109s', ['T9s']],
  ])('%s', (text, expected) => {
    if (expected) expect(names(text)).toEqual(expected);
    else expect(() => parseRange(text)).toThrow();
  });
  it('gère les poids, le dernier l’emporte', () => {
    const r = parseRange('22+, AA:0.5');
    expect(r[0]).toBe(0.5);
    expect(countCombos(r)).toBe(12 * 6 + 3);
  });
  it.each(['AAs', 'A', 'AKx', 'AK:2', 'AK:', 'AK:-1', 'AKs-QJo', 'AKs-T8s', '22-33-44', '1K'])(
    'refuse %s',
    (text) => {
      expect(() => parseRange(text)).toThrow();
    },
  );
  it('aller-retour texte sur des ranges quelconques', async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.constantFrom(0, 0, 1, 1, 0.5, 0.25), { minLength: 169, maxLength: 169 }),
        (range) => {
          expect(parseRange(formatRange(range))).toEqual(range);
        },
      ),
    );
    expect(formatRange(parseRange('22+, A2s+, KTo+'))).toBe('22+, A2s+, KTo+');
  });
  it('retire les cartes mortes', () => {
    expect(countCombos(parseRange('AA'), parseCards('As'))).toBe(3);
    expect(countCombos(parseRange('AK'), parseCards('AsKs'))).toBe(9);
    expect(expandRange(fullRange()).a.length).toBe(1326);
    expect(rangeShare(fullRange())).toBe(1);
  });
  it('distingue une main précise d’une range', () => {
    expect(parseHolding('AsKd').a.length).toBe(1);
    expect(parseHolding('As Kd').a.length).toBe(1);
    expect(parseHolding('AK').a.length).toBe(16);
    expect(parseHolding('AKs, QdJd').a.length).toBe(5);
    // La combinaison précise remplace le poids de sa case.
    const mixed = parseHolding('AKs, AhKh:0.25');
    expect(mixed.a.length).toBe(4);
    expect(mixed.weight.reduce((x, y) => x + y)).toBe(3.25);
    expect(() => parseHolding('AsKd', parseCards('As'))).toThrow(/déjà/);
    expect(() => parseHolding('')).toThrow(/vide/);
  });
});

it('un poids qui contient « 10 » se relit, et « 10 » reste un dix', () => {
  expect(formatRange(parseRange('J4o:0.105, AKs:0.31'))).toBe('AKs:0.31, J4o:0.105');
  expect(formatRange(parseRange('A10s, 1010, 100%:0.1'))).toContain(':0.1');
  expect(parseRange('A10s')).toEqual(parseRange('ATs'));
});
