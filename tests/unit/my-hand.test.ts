import { describe, expect, it } from 'vitest';
import { parseCards } from '../../src/domain/cards.ts';
import { categoryOf, evaluate } from '../../src/domain/evaluator.ts';
import type { Hole } from '../../src/domain/hand.ts';
import { rngFrom, shuffle } from '../../src/domain/rng.ts';
import { myHand } from '../../src/ui/my-hand.ts';

const all = (hole: string, board: string) =>
  myHand(parseCards(hole) as unknown as Hole, parseCards(board))?.map((x) =>
    x.replace(/\u00a0/g, ' '),
  ) ?? null;
const full = (hole: string, board: string) => all(hole, board)?.[0];

describe('main du joueur en clair', () => {
  it('se tait avant le flop', () => {
    expect(all('AsAh', '')).toBeNull();
  });

  it.each([
    ['As8d', '2c7h9s', 'Carte haute : as'],
    ['Kh4d', 'Kc9s2d', 'Paire de rois'],
    ['AhAd', 'Kc9s2d', 'Paire d’as'],
    ['Kh7d', 'Kc7s2d', 'Double paire, rois et sept'],
    ['JhJd', 'Jc7s2d', 'Brelan de valets'],
    ['Jh2d', 'JcJs9d', 'Brelan de valets'],
    ['9h8d', '7c6sTd', 'Quinte au dix'],
    ['9h8d', 'JcQsTd', 'Quinte à la dame'],
    ['KhQd', 'JcAsTd', 'Quinte à l’as'],
    ['Ah9h', '2h5hKh', 'Couleur à cœur'],
    ['KhKd', '7c7sKs', 'Full aux rois par les sept'],
    ['7h7d', '7c7sKs', 'Carré de sept'],
    ['9h8h', '7h6hTh', 'Quinte flush au dix'],
    ['AhKh', 'QhJhTh', 'Quinte flush royale'],
  ])('%s sur %s : %s', (hole, board, text) => {
    expect(full(hole, board)).toBe(text);
  });

  it('nomme la quinte à l’as bas par son cinq, pas par son as', () => {
    expect(full('Ah2d', '3c4s5d')).toBe('Quinte au cinq');
    expect(full('Ah2h', '3h4h5h')).toBe('Quinte flush au cinq');
    // Un six la bat : la plus haute quinte l'emporte.
    expect(full('Ah6d', '2s3c4s5dKh')).toBe('Quinte au six');
  });

  it.each([
    ['As8d', 'KcKh2s', 'Paire sur le tableau'],
    ['As8d', 'KcKh2s2d', 'Double paire sur le tableau'],
    // La paire de trois du joueur ne compte pas : le tableau en a deux meilleures.
    ['3s4d', 'KcKh7s7d3h', 'Double paire sur le tableau'],
    ['As8d', 'KcKhKs', 'Brelan sur le tableau'],
    ['As8d', '2c3h4s5d6h', 'Quinte sur le tableau'],
    ['As8d', '2c4c9cJcKc', 'Couleur sur le tableau'],
    // Une carte de la couleur, mais plus basse que les cinq du tableau.
    ['3c8d', '4c6c9cJcKc', 'Couleur sur le tableau'],
    // Le sept en main ne sert pas : le tableau a déjà le même full.
    ['7s2d', 'KcKhKs7d7h', 'Full sur le tableau'],
    ['As8d', 'KcKhKsKd', 'Carré sur le tableau'],
    ['As8d', '5c6c7c8c9c', 'Quinte flush sur le tableau'],
    ['4s8d', 'Ac9h2s', 'Carte haute sur le tableau'],
  ])('dit ce qui vient du tableau seul : %s sur %s', (hole, board, text) => {
    expect(full(hole, board)).toBe(text);
  });

  it('ne prend pas pour le tableau une combinaison que la main complète', () => {
    expect(full('7s2d', 'KcKh7d')).toBe('Double paire, rois et sept');
    expect(full('7s2d', 'KcKhKs7d')).toBe('Full aux rois par les sept');
    expect(full('AcTd', '4c6c9cJcKc')).toBe('Couleur à trèfle');
    expect(full('7s2d', '2c3h4s5d6h')).toBe('Quinte au sept');
  });

  it.each([
    ['Ah9h', '2h5hKd', 'Tirage couleur'],
    ['9h8d', '7c6sKd', 'Tirage quinte'],
    ['9h8d', '7c5sKd', 'Tirage quinte ventral'],
    ['9h8h', '7h6hKd', 'Tirages couleur et quinte'],
    ['9h8h', '7h5hKd', 'Tirages couleur et ventral'],
    ['KhQh', 'Kd7h2h', 'Paire de rois · tirage couleur'],
    ['As8c', 'KcKh4c9c', 'Paire sur le tableau · tirage couleur'],
    ['9h8h', 'TdJc7hAh', 'Quinte au valet · tirage couleur'],
  ])('ajoute les tirages : %s sur %s', (hole, board, text) => {
    expect(full(hole, board)).toBe(text);
  });

  it('garde les tirages au turn et les efface à la river', () => {
    expect(full('KhQh', 'Kd7h2h3c')).toBe('Paire de rois · tirage couleur');
    expect(full('KhQh', 'Kd7h2h3c4s')).toBe('Paire de rois');
    expect(full('Ah9h', '2h5hKd3c')).toMatch(/^Tirages? couleur/);
    expect(full('Ah9h', '2h5hKd7cJs')).toBe('Carte haute : as');
  });

  it('n’annonce ni tirage couleur à trois cartes, ni tirage derrière une couleur ou un carré', () => {
    expect(full('Ah9h', '2h5dKc')).toBe('Carte haute : as');
    expect(full('Ah9h', '2h5hKh8h')).toBe('Couleur à cœur');
    expect(full('AhQh', 'KcKhKsKd')).toBe('Carré sur le tableau');
  });

  it('donne une forme courte, sans rien couper', () => {
    expect(all('KhTh', 'KdTd7h2h')).toEqual([
      'Double paire, rois et dix · tirage couleur',
      '2 paires K-10 · tir. couleur',
    ]);
    expect(all('KhKd', '7c7sKs')?.[1]).toBe('Full K-7');
    expect(all('As8d', 'KcKh2s')?.[1]).toBe('Au tableau');
    expect(all('9h8h', '7h5hKd')?.[1]).toBe('2 tirages');
  });

  it('dit la catégorie de l’évaluateur, sur 20 000 mains au hasard', () => {
    const words = [
      'Carte haute',
      'Paire',
      'Double paire',
      'Brelan',
      'Quinte',
      'Couleur',
      'Full',
      'Carré',
      'Quinte flush',
    ];
    const rng = rngFrom('main du joueur');
    const seen = new Set<number>();
    for (let i = 0; i < 20_000; i++) {
      const deck = shuffle(
        Array.from({ length: 52 }, (_, c) => c),
        rng,
      );
      const board = deck.slice(2, 5 + (i % 3));
      const texts = myHand([deck[0], deck[1]], board)!;
      const category = categoryOf(evaluate(deck.slice(0, 5 + (i % 3))));
      seen.add(category);
      const draw = /^Tirages? /.test(texts[0]);
      if (draw) expect(category).toBe(0);
      else expect(texts[0]).toMatch(new RegExp(`^${words[category]}(?! flush)`));
      if (board.length === 5) expect(texts[0]).not.toMatch(/tirage/i);
      expect(texts[1].length).toBeLessThanOrEqual(texts[0].length);
    }
    expect(seen.size).toBeGreaterThanOrEqual(8);
  });
});
