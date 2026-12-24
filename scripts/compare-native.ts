/**
 * Rejoue les mêmes calculs dans le module WebAssembly et en natif, puis compare les réponses :
 * `npm run solver:compare`. Demande Rust.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseCards } from '../src/domain/cards.ts';
import { parseHolding } from '../src/strategy/ranges.ts';
import { encodeProblem, type Problem, type Sizing } from '../src/strategy/solver.ts';
import { encodeMaybePrizes, encodeReplay, encodeSetup, encodeActs } from '../src/strategy/table.ts';
import type { TablePrizes, TableSetup } from '../src/strategy/table.ts';
import { call, load, type SolverCall } from '../src/workers/solver-module.ts';

/** Écart permis sur une fréquence ou un gain, en part de la plus grande valeur de la réponse. */
const TOLERANCE = 1e-3;
/** Même ordre que `solver/examples/jumeau.rs`. */
const NAMES: SolverCall[] = [
  'create',
  'hands',
  'open_trunk',
  'open_branch',
  'pass_start',
  'pass_respond',
  'pass_finish',
  'keep_values',
  'look_at_trunk',
  'look_at_branch',
  'equities',
  'replay_table',
  'table_odds',
  'street_open',
  'street_step',
  'street_look',
];

const wasm = await load(readFileSync('src/workers/solver.wasm'));
const calls: number[] = [];
const answers: { group: string; name: string; value: number; output: Float32Array }[] = [];
let group = '';
function run(name: SolverCall, args: number[] = [], input: Float32Array = new Float32Array(0)) {
  calls.push(NAMES.indexOf(name), args.length, ...args, input.length);
  for (const x of input) calls.push(x);
  const answer = call(wasm, name, args, input);
  answers.push({ group, name, ...answer });
  return answer.output;
}

const street = { bets: [0.75], raises: [0.6], allIn: false };
const sizes: [Sizing, Sizing] = [
  [street, street, street],
  [street, street, street],
];
function solve(title: string, board: string, more: Partial<Problem>, rounds: number): void {
  group = title;
  const cards = parseCards(board);
  const problem: Problem = {
    board: cards,
    ranges: [
      parseHolding('22-TT, A2s-AJs, K9s+, QTs+, JTs, T9s, 98s, 87s, ATo+, KJo+', cards),
      parseHolding('55+, A2s+, KTs+, QJs, JTs, T9s, AJo+, KQo', cards),
    ],
    pot: 1000,
    stack: 3000,
    sizes,
    maxRaises: 3,
    donk: false,
    leader: 1,
    rake: { rate: 0, cap: 0 },
    sample: null,
    locks: [],
    ...more,
  };
  const branches = run('create', [], encodeProblem(problem))[1];
  run('hands', [0]);
  run('hands', [1]);
  run('open_trunk');
  for (let i = 0; i < branches; i++) run('open_branch', [i]);
  const pass = (player: number, mode: number) => {
    const reach = run('pass_start', [player, mode]);
    let sum = new Float32Array(0);
    if (branches) {
      const all = run('pass_respond', [player, mode], reach);
      const size = all.length / branches;
      sum = new Float32Array(size);
      all.forEach((x, i) => (sum[i % size] += x));
    }
    run('pass_finish', [player, mode], sum);
  };
  for (let k = 1; k <= rounds; k++) [0, 1].forEach((p) => pass(p, k + 1));
  run('keep_values');
  [0, 1].forEach((p) => pass(p, 0));
  run('look_at_trunk', [], Float32Array.from([0]));
}

solve('Rivière, 32 bits', 'Qs Jh 2h 8d 3c', { wide: true }, 300);
solve('Rivière avec prélèvement', 'Qs Jh 2h 8d 3c', { rake: { rate: 0.05, cap: 300 } }, 100);
solve('Turn, 32 bits', 'Qs Jh 2h 8d', { wide: true, sample: [0, 12] }, 60);
solve('Turn, 16 bits', 'Qs Jh 2h 8d', { sample: [0, 12] }, 60);
solve('Flop, 16 bits', 'Qs Jh 2h', { sample: [6, 3] }, 30);

const setup: TableSetup = {
  button: 6,
  stacks: [2000, 1500, 3000, 2500, 800, 4000, 2200, 1900, 2600],
  small: 50,
  big: 100,
  ante: 0,
  bigAnte: 100,
  straddles: [],
  dead: 0,
  rake: { rate: 0.05, cap: 300, noFlopNoDrop: true },
};
const prizes: TablePrizes = {
  places: [50, 30, 20],
  kind: 'pko',
  heads: [10, 10, 10, 10, 10, 10, 10, 10, 10],
};
const fold = { type: 'fold' } as const;
const before = [fold, fold, fold, fold, fold, { type: 'bet', to: 250 } as const];
before.push(...([{ type: 'call' }, { type: 'call' }, { type: 'call' }] as never[]));
const board = parseCards('Qs Jh 2h');
group = 'Coup rejoué';
run('replay_table', [], encodeReplay(setup, prizes, board, before));

const weights = (text: string) => {
  const out = new Float32Array(1326);
  const { a, b, weight } = parseHolding(text, []);
  a.forEach((x, i) => {
    const [low, high] = x < b[i] ? [x, b[i]] : [b[i], x];
    out[(high * (high - 1)) / 2 + low] = weight[i];
  });
  return [1326, ...out];
};
group = 'Équité à quatre';
const three = ['22+, A2s+, KTs+, ATo+', '55+, A9s+, KQs', '22-99, 54s, 65s, 76s'].map(weights);
run('table_odds', [2000, 7], Float32Array.from([3, ...board, 3, ...three.flat()]));
group = 'Rue à trois';
const folds = before.slice(0, 6);
const hands = [{ type: 'call' } as const, fold, { type: 'call' } as const];
run(
  'street_open',
  [5],
  Float32Array.from([
    ...encodeSetup(setup),
    ...encodeMaybePrizes(prizes),
    3,
    ...board,
    ...encodeActs([...folds, ...hands]),
    ...encodeActs([]),
    ...[1, 0.6, 1, 1, 2],
    3,
    ...three.flat(),
  ]),
);
run('street_step', [20_000]);
run('street_look', [], Float32Array.from([0]));

calls.push(-1);
const dir = mkdtempSync(join(tmpdir(), 'jumeau-'));
const [from, to] = [join(dir, 'appels'), join(dir, 'reponses')];
writeFileSync(from, new Uint8Array(Float32Array.from(calls).buffer));
execFileSync('cargo', ['run', '--release', '--quiet', '--example', 'jumeau', from, to], {
  cwd: 'solver',
  stdio: 'inherit',
});
const native = new Float32Array(new Uint8Array(readFileSync(to)).buffer);
let at = 0;
const worst = new Map<string, number>();
for (const { group, name, value, output } of answers) {
  const other = native[at++];
  const size = native[at++];
  const theirs = native.subarray(at, (at += size));
  if (size !== output.length) throw new Error(`${group}, ${name} : longueurs différentes`);
  const top = output.reduce((m, x) => (Number.isFinite(x) ? Math.max(m, Math.abs(x)) : m), 1e-9);
  let gap = Math.abs(value - other) / Math.max(1, Math.abs(value));
  output.forEach((x, i) => {
    if (Number.isNaN(x) !== Number.isNaN(theirs[i])) gap = Infinity;
    else if (x !== theirs[i] && !Number.isNaN(x))
      gap = Math.max(gap, Math.abs(x - theirs[i]) / top);
  });
  worst.set(group, Math.max(worst.get(group) ?? 0, gap));
}
let failed = false;
for (const [name, gap] of worst) {
  const ok = gap <= TOLERANCE;
  failed ||= !ok;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} : écart relatif au plus ${gap.toExponential(1)}`);
}
process.exit(failed ? 1 : 0);
