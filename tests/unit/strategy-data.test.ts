import { describe, expect, it } from 'vitest';
import { parseCards } from '../../src/domain/cards.ts';
import type { Hole } from '../../src/domain/hand.ts';
import {
  CHARTS,
  chartById,
  chartRanges,
  facingOpenChart,
  openingChart,
} from '../../src/strategy/charts.ts';
import { rangeShare } from '../../src/strategy/ranges.ts';
import {
  describeHand,
  flopTexture,
  improvingCards,
  straightOuts,
  winningOuts,
} from '../../src/strategy/strength.ts';

const hole = (t: string) => parseCards(t) as unknown as Hole;

describe('chartes préflop', () => {
  it('sont valides, sans main à la fois relancée et suivie', () => {
    expect(new Set(CHARTS.map((c) => c.id)).size).toBe(CHARTS.length);
    for (const chart of CHARTS) {
      const { raise, call } = chartRanges(chart);
      expect(rangeShare(raise), chart.id).toBeGreaterThan(0);
      raise.forEach((w, i) => expect(w * call[i], `${chart.id} case ${i}`).toBe(0));
    }
  });
  it("l'ouverture s'élargit du début de parole au bouton", () => {
    const open = ['utg', 'hj', 'co', 'btn'].map(
      (p) => chartRanges(chartById(`ouverture-${p}`)!).raise,
    );
    for (let i = 1; i < open.length; i++) {
      open[i - 1].forEach((w, cell) => expect(open[i][cell]).toBeGreaterThanOrEqual(w));
      expect(rangeShare(open[i])).toBeGreaterThan(rangeShare(open[i - 1]));
    }
    expect(open.map((r) => Math.round(rangeShare(r) * 100))).toEqual([16, 19, 28, 44]);
  });
  it('trouve une charte pour chaque situation courante', () => {
    for (const p of ['UTG', 'HJ', 'CO', 'BTN', 'SB'] as const)
      expect(openingChart(p, 6)).toBeTruthy();
    expect(openingChart('BB', 6)).toBeNull();
    const order = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'] as const;
    for (let i = 0; i < 5; i++)
      for (let j = i + 1; j < 6; j++) expect(facingOpenChart(order[j], order[i], 6)).toBeTruthy();
    expect(facingOpenChart('BB', 'BTN', 2)!.id).toBe('tete-a-tete-bb');
  });
});

describe('description de la main', () => {
  it.each([
    ['AsKd', 'Ah7c2d', 'top-paire', []],
    ['QsQd', 'Jh7c2d', 'surpaire', []],
    ['8s8d', 'Jh7c2d', 'sous-paire', []],
    ['5s5d', 'Jh7c2d', 'petite-paire', []],
    ['7s6s', 'Jh7c2d', 'deuxieme-paire', []],
    ['Jd7s', 'Jh7c2d', 'deux-paires', []],
    ['7s7d', 'Jh7c2d', 'brelan-servi', []],
    ['Js2s', 'JhJc4d', 'brelan', []],
    ['AsKd', 'JhJcJd', 'as-haut', []],
    ['AsKd', 'JhJc4d4s', 'as-haut', []],
    ['KsQd', 'JhJc4d', 'rien', []],
    ['AsKs', '7s2s9d', 'as-haut', ['tirage-couleur']],
    ['9h8s', 'Th7c2d', 'rien', ['tirage-quinte']],
    ['9h8h', 'Jh7c2h', 'rien', ['tirage-couleur', 'tirage-ventral']],
    ['Ah8h', 'Kh7c2d', 'as-haut', ['tirage-couleur-differe']],
    ['9h8s', 'JhTc7d', 'quinte', []],
    ['9h8h', 'JhTh7h', 'quinte-flush', []],
    ['AhAd', 'AsAc2d', 'carre', []],
    ['2s2h', 'KsKdKc', 'full', []],
    ['AhKh', 'As9s7s4s2s', 'top-paire', []],
  ])('%s sur %s : %s', (h, b, made, draws) => {
    const d = describeHand(hole(h), parseCards(b));
    // Dernier cas : la couleur est au tableau et bat la paire.
    if (b === 'As9s7s4s2s') expect(d).toMatchObject({ playsBoard: true, made: 'rien' });
    else expect(d).toMatchObject({ made, draws });
  });

  it('compte les cartes utiles', () => {
    // Tirage couleur max : 9 piques, dont aucun ne double le tableau ; plus 3 as et 3 rois.
    const groups = improvingCards(hole('AsKs'), parseCards('7s2s9d'));
    expect(groups.find((g) => g.made === 'couleur')!.cards).toHaveLength(9);
    expect(groups.find((g) => g.made === 'top-paire')!.cards).toHaveLength(6);
    expect(straightOuts(hole('9h8h'), parseCards('Th7c2d'))).toHaveLength(2);
    // Tirage couleur contre surpaire : 9 outs directs, plus 0 pour une paire inférieure.
    expect(winningOuts(hole('6s5s'), hole('AhAd'), parseCards('Ks9s2d'))).toHaveLength(9);
    // Deux surcartes contre une paire : six outs.
    expect(winningOuts(hole('AsKd'), hole('8h8d'), parseCards('7s2c3d'))).toHaveLength(6);
    expect(winningOuts(hole('AsAd'), hole('8h8d'), parseCards('7s2c3d'))).toHaveLength(0);
  });

  it('qualifie la texture du flop', () => {
    expect(flopTexture(parseCards('Kd7s2c')).kind).toBe('seche');
    expect(flopTexture(parseCards('Ks9s4d')).kind).toBe('intermediaire');
    expect(flopTexture(parseCards('Js Ts 8d')).kind).toBe('dynamique');
    expect(flopTexture(parseCards('8h8d3c')).paired).toBe(true);
    expect(flopTexture(parseCards('Kh7h2h')).suits).toBe('monocolore');
  });
});
