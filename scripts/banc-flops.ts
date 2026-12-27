/**
 * Banc d'essai des règles au flop, sur des ranges entières : toutes les mains d'une range, à leur
 * fréquence, sur les cinquante flops résolus de trois situations.
 *
 *   npx tsx scripts/banc-flops.ts            (environ une minute)
 *   npx tsx scripts/banc-flops.ts --une=1    (toutes les mains, au lieu d'une sur quatre)
 *
 * Il complète `banc-heuristique.ts`, dont les puzzles sont choisis pour poser une question nette : la
 * bonne réponse y est tirée à chances égales, si bien qu'une réponse rare y compte trop. Une règle qui
 * gagne là-bas peut perdre ici, et c'est ici qu'on tranche.
 *
 * Perte : ce que coûte la première recommandation du conseil, en part du pot au flop, à la taille calculée
 * la plus proche. Une action que le conseil juge « correcte » sans la préférer ne compte pas.
 */
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { cardsToString } from '../src/domain/cards.ts';
import { parseLine, replay, type HandSetup } from '../src/domain/record.ts';
import type { Hole } from '../src/domain/hand.ts';
import { advise } from '../src/strategy/advice.ts';
import { classifier } from '../src/strategy/opponents.ts';
import { cellOfCards } from '../src/strategy/ranges.ts';

const SAMPLES = 1500;
/** Tailles calculées à la mise, en part du pot. */
const SIZES = [1 / 3, 3 / 4];

interface Spot {
  name: string;
  table: string;
  line: string;
  stack: number;
  /** Place du joueur à la table, puis dans le calcul : 0 parle en premier. */
  seat: number;
  side: 0 | 1;
  facing: boolean;
}
const spot = (
  table: string,
  stack: number,
  seat: number,
  side: 0 | 1,
  bet: string,
  raised: string,
): Spot[] => [
  { name: `${table}, à vous de miser`, table, stack, seat, side, line: bet, facing: false },
  { name: `${table}, face à une relance`, table, stack, seat, side, line: raised, facing: true },
];
const SPOTS = [
  ...spot('bouton-100', 100, 0, 1, 'f f f r2.5 f c / x', 'f f f r2.5 f c / x b1.82 r7.3'),
  // Sans l'ante de la table : le pot affiché au conseil est un peu plus petit que celui du calcul.
  ...spot('bouton-30', 30, 0, 1, 'f f f r2.1 f c / x', 'f f f r2.1 f c / x b1.9 r7.6'),
  ...spot(
    ...(['bouton-relance-100', 100, 2, 0] as const),
    'f f f r2.5 f r10 c /',
    'f f f r2.5 f r10 c / b6.77 r27.19',
  ),
];

const folder = new URL('../public/tables/puzzles/', import.meta.url);

/** Format écrit par `puzzles assembler` : voir `solver/src/puzzle/flop.rs`. */
function* hands({ table, side, facing }: Spot, every: number) {
  const d = gunzipSync(readFileSync(fileURLToPath(new URL(`${table}.flops.tab`, folder))));
  const ranges = [0, 1].map((p) =>
    Array.from({ length: 169 }, (_, i) => d.readFloatLE(24 + 676 * p + 4 * i)),
  );
  for (let o = 24 + 8 * 169; o < d.length; o += 4 + d.readUInt32LE(o)) {
    const board = [d[o + 4], d[o + 5], d[o + 6]];
    const [mine, theirs] = [side, 1 - side].map((p) => {
      const list: { hole: Hole; weight: number }[] = [];
      for (let b = 1; b < 52; b++)
        for (let a = 0; a < b; a++) {
          const weight = ranges[p][cellOfCards(a, b)];
          if (!board.includes(a) && !board.includes(b) && weight >= 0.01)
            list.push({ hole: [a, b], weight });
        }
      return list;
    });
    const n = mine.length;
    const first = o + 12;
    const block = (count: number) => 3 * 3 * count + 2 * count;
    const p = facing ? first + block(n) + block(theirs.length) : first;
    for (let i = 0; i < n; i++) {
      if ((i * 7919) % every) continue;
      const sum = d[p + i] + d[p + n + i] + d[p + 2 * n + i];
      if (Math.abs(sum - 250) > 2) throw new Error(`${table} : lecture décalée, somme ${sum}`);
      const arrives = facing ? d[first + n + i] / 250 : 1;
      const weight = mine[i].weight * arrives;
      if (weight < 0.02) continue;
      const loss = [0, 1, 2].map((a) => d.readUInt16LE(p + 5 * n + 2 * (a * n + i)) / 5000);
      yield { board, hole: mine[i].hole, weight, loss };
    }
  }
}

function measure(s: Spot, every: number): string[] {
  const totals = new Map<string, { hands: number; weight: number; loss: number }>();
  for (const { board, hole, weight, loss } of hands(s, every)) {
    const setup: HandSetup = {
      button: 0,
      smallBlind: 50,
      bigBlind: 100,
      stacks: new Array<number>(6).fill(s.stack * 100),
      holes: Array.from({ length: 6 }, (_, i) => (i === s.seat ? cardsToString(hole) : null)),
      board: cardsToString(board),
    };
    const state = replay(setup, parseLine(setup, s.line)).at(-1)!;
    const advice = advise(state, { seed: 'banc', samples: SAMPLES });
    const pick = advice.lines.find((l) => l.verdict === 'best')!;
    const pot = advice.facts.pot;
    const near = (to: number) =>
      Math.abs(to / pot - SIZES[0]) < Math.abs(to / pot - SIZES[1]) ? 1 : 2;
    const index = s.facing
      ? ['fold', 'call', 'raise'].indexOf(pick.type)
      : pick.type === 'check'
        ? 0
        : near(pick.to!);
    for (const key of ['toutes', classifier(board)(hole)]) {
      const t = totals.get(key) ?? { hands: 0, weight: 0, loss: 0 };
      totals.set(key, {
        hands: t.hands + 1,
        weight: t.weight + weight,
        loss: t.loss + weight * loss[index],
      });
    }
  }
  return [...totals].map(
    ([key, t]) =>
      `| ${s.name} | ${key} | ${t.hands} | ${((100 * t.loss) / t.weight).toFixed(1).replace('.', ',')} |`,
  );
}

const arg = (name: string) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const every = Number(arg('une') ?? 4);
const only = arg('part');
if (only) console.log(measure(SPOTS[Number(only)], every).join('\n'));
else {
  console.log(
    '| Situation | Mains | Nombre | Perte moyenne, en % du pot |\n| --- | --- | --- | --- |',
  );
  const run = (i: number) =>
    promisify(execFile)('npx', [
      ...['tsx', fileURLToPath(import.meta.url), `--part=${i}`, `--une=${every}`],
    ]);
  // Trois calculs à la fois : la machine de travail a quatre cœurs.
  for (const batch of [
    [1, 3, 5],
    [0, 2, 4],
  ])
    for (const { stdout } of await Promise.all(batch.map(run))) process.stdout.write(stdout);
}
