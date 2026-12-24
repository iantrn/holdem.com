import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCards, type Card } from '../../src/domain/cards.ts';
import type { SolverMove } from '../../src/strategy/solver.ts';
import {
  decodeReplay,
  encodeReplay,
  postflopOrder,
  seatName,
  type TablePrizes,
  type TableSetup,
} from '../../src/strategy/table.ts';
import { call, load } from '../../src/workers/solver-module.ts';

const wasm = await load(readFileSync('src/workers/solver.wasm'));
const even = (players: number, stack: number, more: Partial<TableSetup> = {}): TableSetup => ({
  button: 0,
  stacks: Array.from({ length: players }, () => stack),
  small: 50,
  big: 100,
  ante: 0,
  bigAnte: 0,
  straddles: [],
  dead: 0,
  rake: { rate: 0, cap: 0, noFlopNoDrop: true },
  ...more,
});
/** « f » se coucher, « x » parole, « c » suivre, un nombre : total misé. */
const line = (text: string): SolverMove[] =>
  text.split(' ').map((m) => {
    const type = ({ f: 'fold', x: 'check', c: 'call' } as const)[m];
    return type ? { type } : { type: 'bet', to: Number(m) };
  });
function replay(
  setup: TableSetup,
  acts: SolverMove[],
  board = '',
  hands: (readonly [Card, Card] | null)[] = [],
  prizes: TablePrizes | null = null,
) {
  const input = encodeReplay(setup, prizes, parseCards(board), acts, hands);
  const { output } = call(wasm, 'replay_table', [], input);
  return decodeReplay(output, setup.stacks.length, acts.length, prizes !== null);
}
const pair = (text: string) => parseCards(text) as unknown as [Card, Card];

describe('table de 2 à 9 joueurs', () => {
  it('nomme les places selon leur nombre', () => {
    const names = (n: number) => Array.from({ length: n }, (_, i) => seatName(i, 0, n)).join(' ');
    expect(names(2)).toBe('BTN BB');
    expect(names(3)).toBe('BTN SB BB');
    expect(names(6)).toBe('BTN SB BB UTG HJ CO');
    expect(names(9)).toBe('BTN SB BB UTG UTG+1 MP LJ HJ CO');
    expect(postflopOrder([0, 2, 4], 0, 6)).toEqual([2, 4, 0]);
  });

  it('à deux, le bouton poste la petite blinde et parle le premier avant le flop', () => {
    const { states } = replay(even(2, 10_000), line('c x'), 'Qs Jh 2h');
    expect(states[0].toAct).toBe(0);
    expect(states[0].seats.map((s) => s.bet)).toEqual([50, 100]);
    expect(states[2]).toMatchObject({ phase: 'mises', street: 1, toAct: 1, pot: 200 });
  });

  it('donne les relances permises', () => {
    // Relance à 7 bb : la suivante ajoute au moins 4,5 bb.
    const { states } = replay(even(6, 10_000), line('250 700'));
    expect(states[0].legal.raise).toEqual([200, 10_000]);
    expect(states[1].legal).toMatchObject({ fold: true, check: false, call: 250 });
    expect(states[2].legal.raise?.[0]).toBe(1150);
  });

  it('sépare les pots, rend la mise non suivie et paie les gagnants', () => {
    const setup = even(3, 0, { stacks: [1000, 5000, 3000] });
    const { end } = replay(setup, line('1000 5000 c'), 'Qs Jh 2h 8d 3c', [
      pair('QcQd'),
      pair('AcKc'),
      pair('JcJd'),
    ]);
    expect(end?.pots).toEqual([
      { amount: 3000, seats: [0, 1, 2] },
      { amount: 4000, seats: [1, 2] },
    ]);
    expect(end?.returned).toEqual({ seat: 1, amount: 2000 });
    expect(end?.stacks).toEqual([3000, 2000, 4000]);
  });

  it('compte les prix d’un tournoi', () => {
    const setup = even(3, 1000);
    const prizes: TablePrizes = { places: [50, 30, 20], kind: 'aucune', heads: [] };
    const { end } = replay(
      setup,
      line('1000 c f'),
      'Qs Jh 2h 8d 3c',
      [pair('QcQd'), pair('JcJd'), null],
      prizes,
    );
    // La petite blinde sort la première : elle touche le troisième prix.
    expect(end?.values?.[1]).toBeCloseTo(20, 4);
    expect(end?.values?.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 3);
  });

  it('refuse un coup impossible', () => {
    expect(() => replay(even(6, 10_000), line('150'))).toThrow('Montant hors limites');
    expect(() => replay(even(1, 10_000), [])).toThrow('Il faut de 2 à 9 joueurs');
  });
});
