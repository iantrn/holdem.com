import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { cellIndex } from '../../src/strategy/ranges.ts';
import {
  combosOf,
  decodeRanges,
  lineState,
  moveTotals,
  nodeDoubts,
  QUALITY,
  rangePlayers,
  rangeSources,
  RARE,
  tableDoubts,
  walkRanges,
  type RangeIndex,
  type RangeNode,
  type RangePart,
  type RangeTable,
} from '../../src/strategy/range-library.ts';
import { FORMATS } from '../../src/strategy/situation.ts';
import type { SolverMove } from '../../src/strategy/solver.ts';

const DIR = 'public/tables/ranges';
const raw = (name: string) => new Uint8Array(gunzipSync(readFileSync(`${DIR}/${name}`)));
const index = JSON.parse(new TextDecoder().decode(raw('index.json'))) as RangeIndex;
const parts = new Map<string, RangePart>();
const partOf = (table: RangeTable, rank: number) => {
  const name = `${table.id}-${rank}.tab`;
  const part = parts.get(name) ?? decodeRanges(raw(name));
  parts.set(name, part);
  return part;
};
const read = (table: RangeTable, id: number): Promise<RangeNode> => {
  const rank = table.starts.findLastIndex((from) => from <= id);
  return Promise.resolve(partOf(table, rank).node(id - table.starts[rank]));
};
const AA = cellIndex(12, 12, false);
const FOLD: SolverMove = { type: 'fold' };

describe('lecture d’une table écrite à la main', () => {
  /** Deux places, une décision : se coucher ou partir à tapis à 10 bb. */
  const bytes = (() => {
    const head = new DataView(new ArrayBuffer(8 + 8 + 2 * 9));
    'HRL1'.split('').forEach((c, i) => head.setUint8(i, c.charCodeAt(0)));
    head.setUint32(4, 1, true);
    [0, 2, 7, 30].forEach((x, i) => head.setUint8(8 + i, x));
    head.setFloat32(12, 0.5, true);
    head.setInt32(21, -2, true);
    head.setUint8(25, 3);
    head.setUint32(26, 1000, true);
    head.setInt32(30, -2, true);
    const fold = new Uint8Array(169).fill(150);
    const jam = new Uint8Array(169).fill(50);
    const ev = new Int16Array(169).fill(-125);
    return Uint8Array.from([
      ...new Uint8Array(head.buffer),
      ...fold,
      ...jam,
      ...ev.map((x) => x & 255),
      ...ev.map((x) => (x >> 8) & 255),
    ]);
  })();

  test('actions, fréquences et EV', () => {
    const part = decodeRanges(bytes);
    expect(part.count).toBe(1);
    const node = part.node(0);
    expect(node.moves).toEqual([FOLD, { type: 'bet', to: 1000 }]);
    expect(node.next).toEqual([-2, -2]);
    expect([node.odds, node.drift, node.guessed]).toEqual([0.5, 0.07, 0.3]);
    expect([node.play[0][0], node.play[1][168]]).toEqual([0.75, 0.25]);
    expect([node.gains[0][5], node.gains[1][5]]).toEqual([0, -1.25]);
    const [fold, jam] = moveTotals({ id: 0, node, range: new Float32Array(169).fill(1) });
    expect(fold.combos).toBeCloseTo(994.5);
    expect(jam.share).toBeCloseTo(0.25);
    expect(jam.gain).toBeCloseTo(-1.25);
  });

  test('un fichier coupé ou étranger est refusé', () => {
    expect(() => decodeRanges(bytes.subarray(0, 700))).toThrow('incomplète');
    expect(() => decodeRanges(new Uint8Array(20))).toThrow('illisible');
  });
});

test('les fichiers publiés et la liste vont ensemble', () => {
  for (const table of index.tables) {
    const nodes = table.starts.map((_, k) => partOf(table, k).count).reduce((a, b) => a + b, 0);
    expect(nodes, table.id).toBe(table.nodes);
    table.bytes.forEach((size, k) =>
      expect(readFileSync(`${DIR}/${table.id}-${k}.tab`).length).toBe(size),
    );
  }
  expect(existsSync(`${DIR}/${index.tables[0].id}-0.tab`)).toBe(true);
});

test('chaque format ouvre une range à chaque position', async () => {
  for (const format of FORMATS) {
    const seats = rangePlayers(index, format);
    expect(seats.length, format).toBeGreaterThan(0);
    for (const players of seats)
      for (const source of rangeSources(index, format, players)) {
        // Toutes les places parlent quand personne n'est entré, sauf la grosse blinde.
        for (let k = 0; k < players - 1; k++) {
          const line = new Array<SolverMove>(k).fill(FOLD);
          const walk = await walkRanges(source, line, read);
          const name = `${source.table.id} à ${players}, place ${k}`;
          expect(walk.end, name).toBe('decision');
          expect(walk.steps[k].node.seat, name).toBe(k);
          expect(combosOf(walk.steps[k].range), name).toBeCloseTo(1326);
          const { play, moves } = walk.steps[k].node;
          expect(play.reduce((s, row) => s + row[AA], 0)).toBeCloseTo(1);
          const folds = moves.findIndex((m) => m.type === 'fold');
          expect(play[folds][AA], `${name}, as`).toBeLessThanOrEqual(QUALITY.aces);
        }
      }
  }
});

test('une ligne se suit, se raccourcit, et resserre les ranges', async () => {
  const [source] = rangeSources(index, 'spin', 3).filter((s) => s.table.stack === 2500);
  const start = await walkRanges(source, [], read);
  const raise = start.steps[0].node.moves.find((m) => m.type === 'bet')!;
  const line: SolverMove[] = [raise, FOLD, { type: 'call' }];
  const walk = await walkRanges(source, line, read);
  expect(walk.end).toBe('fini');
  expect(walk.ranges[1]).toBeNull();
  const opened = moveTotals(start.steps[0])[start.steps[0].node.moves.indexOf(raise)].combos;
  expect(combosOf(walk.ranges[0]!)).toBeCloseTo(opened, 3);
  // Une action que la table ne propose pas arrête la ligne à la décision.
  const odd = await walkRanges(source, [{ type: 'bet', to: 777 }], read);
  expect([odd.end, odd.acts.length]).toEqual(['decision', 0]);
});

test('à moins de neuf joueurs, les premières places de la table de neuf sont couchées', async () => {
  const [nine] = rangeSources(index, 'mtt', 9);
  const six = rangeSources(index, 'mtt', 6).find((s) => s.table.id === nine.table.id)!;
  const folded = await walkRanges(nine, [FOLD, FOLD, FOLD], read);
  const first = await walkRanges(six, [], read);
  expect(first.steps[0].node.seat).toBe(0);
  expect(first.steps[0].id).toBe(folded.steps[3].id);
  expect(rangePlayers(index, 'spin')).toEqual([2, 3]);
});

test('mises et pot le long d’une ligne', async () => {
  const [source] = rangeSources(index, 'spin', 3).filter((s) => s.table.stack === 2500);
  const start = await walkRanges(source, [], read);
  const raise = start.steps[0].node.moves.find((m) => m.type === 'bet')!;
  const acts: SolverMove[] = [raise, FOLD, { type: 'call' }];
  const { steps } = await walkRanges(source, acts, read);
  const setup = {
    button: 0,
    stacks: [2500, 2500, 2500],
    small: 50,
    big: 100,
    ante: 0,
    bigAnte: 100,
    straddles: [],
    dead: 0,
    rake: { rate: 0, cap: 0, noFlopNoDrop: true },
  };
  const state = lineState(setup, steps, acts);
  const to = raise.type === 'bet' ? raise.to : 0;
  expect(state.bets).toEqual([to, 50, to]);
  expect(state.pot).toBe(2 * to + 50 + 100);
  expect(state.left).toEqual([2500 - to, 2450, 2400 - to]);
  expect(state.folded).toEqual([false, true, false]);
});

test('chaque table respecte les critères ou porte une réserve', () => {
  for (const table of index.tables) {
    const doubts = tableDoubts(table);
    expect(doubts.includes('exploitable'), table.id).toBe(table.gap > QUALITY.gap);
    expect(doubts.includes('instable'), table.id).toBe(table.drift > QUALITY.drift);
    // Au-delà, une table ne se publie pas du tout.
    expect(table.gap, table.id).toBeLessThan(5 * QUALITY.gap);
    // La borne basse ne dépasse pas la haute, et l'écart affiché est leur milieu.
    const [low, high] = table.between;
    expect(low, table.id).toBeLessThanOrEqual(high);
    expect(table.gap, table.id).toBeCloseTo((low + high) / 2, 3);
    for (const part of table.starts.keys()) {
      const { count, node } = partOf(table, part);
      for (let i = 0; i < count; i += 97) {
        const n = node(i);
        // Une place qui ne peut que se coucher n'a rien à décider.
        expect(n.moves.length, `${table.id}, nœud ${i}`).toBeGreaterThan(1);
        expect(nodeDoubts(n).includes('rare')).toBe(n.odds < QUALITY.odds);
        for (const next of n.next) expect(next).toBeGreaterThanOrEqual(-2);
        for (const g of [0, 40, 168])
          expect(n.play.reduce((s, row) => s + row[g], 0)).toBeCloseTo(1);
      }
    }
  }
  expect(RARE).toBe(-1);
});
