/**
 * Choisit les situations de flop à résoudre d'avance : `npx tsx scripts/couverture-flops.ts [nombre] [noms…]`.
 * Les situations nommées, déjà résolues ou en cours, sont prises d'office et en premier.
 * Relève les coups à deux de la bibliothèque de ranges, les pondère par leur probabilité, puis prend une à une
 * la situation qui couvre le plus de coups encore sans table, selon les limites de `nearestFlop`. Écrit
 * `solver/target/flops.txt`, lu par `tables flop --liste`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { FLOP_LIMITS } from '../src/strategy/flop-table.ts';
import { cellCombos } from '../src/strategy/ranges.ts';
import {
  combosOf,
  decodeRanges,
  DONE,
  lineState,
  rangeSources,
  type RangeIndex,
  type RangePart,
  type RangeStep,
} from '../src/strategy/range-library.ts';
import type { SolverMove } from '../src/strategy/solver.ts';
import { postflopOrder, seatName, type TableSetup } from '../src/strategy/table.ts';
import { buttonOf, PRESETS, readForm } from '../src/ui/screens/study/table-form.ts';

const DIR = 'public/tables/ranges';
const WANTED = Number(process.argv[2] ?? 30);
const KEPT = process.argv.slice(3);
/** Une ligne plus rare, à sa table, ne pèse rien dans le choix. */
const RARE = 2e-4;
const load = (name: string) => new Uint8Array(gunzipSync(readFileSync(`${DIR}/${name}`)));
const index = JSON.parse(new TextDecoder().decode(load('index.json'))) as RangeIndex;

interface Spot {
  name: string;
  table: string;
  pot: number;
  stack: number;
  leader: number;
  rake: { rate: number; cap: number };
  /** Hors de position d'abord. */
  ranges: Float32Array[];
  weight: number;
}
const spots: Spot[] = [];

function collect(format: 'cash' | 'mtt' | 'spin', players: number): void {
  for (const { table, skip } of rangeSources(index, format, players)) {
    const ready = readForm({
      ...PRESETS[format],
      players,
      stacks: String(table.stack / 100),
    });
    if (typeof ready === 'string') throw new Error(ready);
    const setup: TableSetup = ready.setup;
    const parts = new Map<number, RangePart>();
    const read = (id: number) => {
      const rank = table.starts.findLastIndex((from) => from <= id);
      const part = parts.get(rank) ?? decodeRanges(load(`${table.id}-${rank}.tab`));
      parts.set(rank, part);
      return part.node(id - table.starts[rank]);
    };
    let root = 0;
    for (let i = 0; i < skip; i++) root = read(root).next[0];
    const visit = (
      id: number,
      odds: number,
      ranges: (Float32Array | null)[],
      steps: RangeStep[],
      acts: SolverMove[],
    ): void => {
      if (id === DONE) {
        const order = postflopOrder(
          ranges.flatMap((r, i) => (r ? [i] : [])),
          setup.button,
          players,
        );
        const state = lineState(setup, steps, acts);
        const stack = Math.min(...order.map((i) => state.left[i]));
        if (order.length !== 2 || stack <= 0) return;
        const last = acts.findLastIndex((m) => m.type === 'bet');
        const names = acts.flatMap((m, k) =>
          m.type === 'fold'
            ? []
            : [
                `${seatName(steps[k].node.seat, buttonOf(players), players)}${m.type === 'bet' ? m.to : m.type[0]}`,
              ],
        );
        spots.push({
          name: [table.id, ...names].join('-').toLowerCase().replaceAll('+', ''),
          table: table.id,
          pot: state.pot,
          stack,
          leader: last < 0 ? -1 : order.indexOf(steps[last].node.seat),
          rake: setup.rake,
          ranges: order.map((i) => ranges[i]!),
          weight: odds,
        });
        return;
      }
      if (id < 0) return;
      const found = read(id);
      const node = { ...found, seat: found.seat - skip };
      const range = ranges[node.seat]!;
      const all = combosOf(range);
      node.moves.forEach((m, a) => {
        const after = range.map((w, c) => w * node.play[a][c]);
        const p = (odds * combosOf(after)) / all;
        if (p < RARE) return;
        const next = ranges.map((r, i) =>
          i === node.seat ? (m.type === 'fold' ? null : after) : r,
        );
        visit(node.next[a], p, next, [...steps, { id, node, range }], [...acts, m]);
      });
    };
    visit(
      root,
      1,
      Array.from({ length: players }, () => new Float32Array(169).fill(1)),
      [],
      [],
    );
  }
}
for (const n of [9, 6, 2]) {
  collect('cash', n);
  collect('mtt', n);
}
collect('spin', 3);

const shares = (r: Float32Array) => {
  const all = combosOf(r);
  return r.map((w, c) => (w * cellCombos(c)) / all);
};
const ready = spots.map((s) => ({ ...s, spr: s.stack / s.pot, parts: s.ranges.map(shares) }));
type Ready = (typeof ready)[number];
const apart = (a: Float32Array, b: Float32Array) =>
  a.reduce((s, x, c) => s + Math.abs(x - b[c]), 0) / 2;
const covers = (a: Ready, b: Ready) =>
  a.leader === b.leader &&
  Math.abs(Math.log(a.spr / b.spr)) <= FLOP_LIMITS.depth &&
  apart(a.parts[0], b.parts[0]) <= FLOP_LIMITS.ranges &&
  apart(a.parts[1], b.parts[1]) <= FLOP_LIMITS.ranges;

const total = ready.reduce((s, x) => s + x.weight, 0);
let left = ready;
const chosen: Ready[] = [];
console.log(`${ready.length} lignes à deux relevées dans ${index.tables.length} tables`);
while (chosen.length < WANTED && left.length) {
  // Les candidates : les lignes qui pèsent le plus parmi celles qui restent.
  const kept = KEPT[chosen.length];
  const list = kept
    ? ready.filter((x) => x.name === kept)
    : left
        // À six joueurs, « UTG » n'est pas la même place qu'à neuf : deux lignes peuvent porter le même nom.
        .filter((x) => !chosen.some((y) => y.name === x.name))
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 300);
  if (!list.length) throw new Error(`Situation inconnue : ${kept}`);
  const best = list
    .map((x) => ({ x, sum: left.reduce((s, y) => s + (covers(x, y) ? y.weight : 0), 0) }))
    .reduce((a, b) => (b.sum > a.sum ? b : a));
  chosen.push(best.x);
  left = left.filter((y) => !covers(best.x, y));
  const done = 1 - left.reduce((s, y) => s + y.weight, 0) / total;
  console.log(
    `${chosen.length}. ${best.x.name} : tapis/pot ${best.x.spr.toFixed(1)}, ${(done * 100).toFixed(1)} % des coups couverts`,
  );
}
writeFileSync(
  'solver/target/flops.txt',
  chosen
    .map((s) =>
      [
        s.name,
        s.table,
        s.pot,
        s.stack,
        s.leader,
        s.rake.rate,
        s.rake.cap,
        ...s.ranges.map((r) => [...r].map((w) => Number(w.toFixed(5))).join(' ')),
      ].join(';'),
    )
    .join('\n') + '\n',
);
