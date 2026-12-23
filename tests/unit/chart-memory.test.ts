import { describe, expect, it } from 'vitest';
import { chartById, CHART_VERSION, CHARTS } from '../../src/strategy/charts.ts';
import { cellName, CELLS } from '../../src/strategy/ranges.ts';
import {
  chartMove,
  checkChart,
  currentScore,
  type ChartMove,
} from '../../src/training/chart-memory.ts';

const perfect = (id: string) =>
  Array.from({ length: CELLS }, (_, c) => chartMove(chartById(id)!, c));
const cellIndex = (name: string) =>
  Array.from({ length: CELLS }, (_, c) => cellName(c)).indexOf(name);
const blank = (): ChartMove[] => new Array<ChartMove>(CELLS).fill('fold');

describe('copie d’une charte', () => {
  it('donne 100 % à une copie parfaite de chaque charte, et à elle seule', () => {
    for (const chart of CHARTS) {
      const copy = perfect(chart.id);
      const check = checkChart(chart, copy);
      expect(check.overlap).toBe(1);
      expect(check.combos).toMatchObject({ missed: 0, extra: 0, wrong: 0 });
      for (const cell of [0, 84, 168]) {
        const other = [...copy];
        other[cell] = copy[cell] === 'raise' ? 'call' : 'raise';
        expect(checkChart(chart, other).overlap).toBeLessThan(1);
      }
    }
  });

  it('sépare les quatre cas et compte en combinaisons', () => {
    const chart = chartById('bb-face-co')!;
    const copy = perfect(chart.id);
    copy[cellIndex('AA')] = 'fold'; // oubliée, 6 combinaisons
    copy[cellIndex('72o')] = 'raise'; // en trop, 12
    copy[cellIndex('KK')] = 'call'; // mauvaise action, 6
    copy[cellIndex('A2s')] = 'raise'; // mauvaise action, 4
    const { combos, cells, overlap } = checkChart(chart, copy);
    expect(combos).toMatchObject({ missed: 6, extra: 12, wrong: 10 });
    expect(cells.missed[cellIndex('AA')]).toBe(1);
    expect(cells.extra[cellIndex('72o')]).toBe(1);
    expect(cells.wrong[cellIndex('KK')]).toBe(1);
    expect(overlap).toBeCloseTo(combos.right / (combos.right + 28), 12);
  });

  it('ne récompense pas une grille vide', () => {
    for (const chart of CHARTS) expect(checkChart(chart, blank()).overlap).toBe(0);
  });

  it('oublie le score d’une charte qui a changé', () => {
    const score = { overlap: 0.8, at: 1 };
    expect(currentScore({ a: { ...score, version: CHART_VERSION } }, 'a')?.overlap).toBe(0.8);
    expect(currentScore({ a: { ...score, version: CHART_VERSION + 1 } }, 'a')).toBeUndefined();
    expect(currentScore(undefined, 'a')).toBeUndefined();
  });
});
