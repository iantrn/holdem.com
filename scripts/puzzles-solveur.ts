/**
 * Met à plat, pour les puzzles, les décisions des solutions préflop de `src/strategy/data/preflop/`.
 * Écrit `solver/target/puzzles/solveur.json`, relu par `puzzles assembler`. Montants et gains en centièmes
 * de grosse blinde, entiers partout. Lancer : npx tsx scripts/puzzles-solveur.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import {
  PREFLOP_SPOTS,
  type PreflopMove,
  type PreflopSolution,
  type PreflopSpot,
} from '../src/strategy/preflop-solver.ts';
import { cellCombos, parseRange, type Range } from '../src/strategy/ranges.ts';

const OUT = 'solver/target/puzzles';
/** Écart à l'équilibre permis au jeu résolu : 0,5 % de la base des petits pots, qui vaut 5 bb. */
const GAP = 2.5;
/** Ligne moins fréquente que cela : pas de puzzle. */
const SELDOM = 5e-4;
/** Au-delà de 100 bb, les autres tables n'ont pas d'équivalent. */
const DEEPEST = 10_000;
const UNKNOWN = -1_000_000;
/** Places d'une table à six, dans l'ordre de parole avant le flop. */
const SEATS = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
/** Thèmes de `pre.rs` : ouverture, défense de blinde, sur-relance, face à un 3-bet, face à un 4-bet. */
const [OPEN, BLIND, RERAISE, THREE, FOUR] = [0, 1, 2, 4, 5];

type Pair = [number, number];
interface Place {
  id: number;
  line: Pair[];
  reach: [Range, Range];
  odds: number;
  raises: number;
}

const weight = (r: Range) => r.reduce((s, x, c) => s + x * cellCombos(c), 0);
const whole = (r: Range, scale: number) => r.map((x) => Math.round(x * scale));

function flatten(spot: PreflopSpot, solution: PreflopSolution) {
  const duel = spot.group === 'tete-a-tete';
  const seats = duel ? [0, 1] : spot.names.map((n) => SEATS.indexOf(n));
  const players = duel ? 2 : 6;
  // Les autres places se couchent dès que leur tour vient.
  const folds = (from: number, to: number): Pair[] =>
    Array.from({ length: Math.max(0, to - from - 1) }, () => [0, 0]);
  const opened = spot.opened ? parseRange(spot.opened.range) : new Array<number>(169).fill(1);
  const start: Place = {
    id: 0,
    line: spot.opened
      ? [...folds(-1, seats[0]), [3, spot.opened.to], ...folds(seats[0], seats[1])]
      : folds(-1, seats[0]),
    reach: [opened, new Array<number>(169).fill(1)],
    odds: weight(opened) / 1326,
    raises: spot.opened ? 1 : 0,
  };
  const step = (p: Place, m: PreflopMove): Place => {
    const me = solution.nodes[p.id].player!;
    const reach: [Range, Range] = [...p.reach];
    reach[me] = reach[me].map((x, c) => (x * m.play[c]) / 1000);
    const kind = ['fold', 'check', 'call', 'bet'].indexOf(m.type);
    // Après la première parole du second joueur, les places derrière lui se couchent.
    const first = me === 1 && p.id === 0 && !!spot.opened;
    return {
      id: m.child,
      line: [...p.line, [kind, m.to], ...(first ? folds(seats[1], players) : [])],
      reach,
      odds: (p.odds * weight(reach[me])) / Math.max(weight(p.reach[me]), 1e-9),
      raises: p.raises + Number(m.type === 'bet'),
    };
  };
  const places: Place[] = [];
  const todo = [start];
  for (let p = todo.shift(); p; p = todo.shift()) {
    const node = solution.nodes[p.id];
    if (node.kind !== 'action' || p.odds < SELDOM) continue;
    places.push(p);
    for (const m of node.moves!) todo.push(step(p, m));
  }
  // Une grosse blinde qui peut dire parole n'entre dans aucun scénario : seule sa suite est gardée.
  const kept = places.filter((p) => solution.nodes[p.id].moves![0].type === 'fold');
  const rank = new Map(kept.map((p, i) => [p.id, i]));
  const nodes = kept.map((p) => {
    const node = solution.nodes[p.id];
    const me = node.player!;
    const theme = [OPEN, seats[me] >= players - 2 ? BLIND : RERAISE, THREE][p.raises] ?? FOUR;
    return {
      theme,
      line: p.line,
      odds: Math.round(p.odds * 1e6),
      reach: whole(p.reach[me], 1e5),
      rival: seats[1 - me],
      range: whole(p.reach[1 - me], 1e5),
      actions: node.moves!.map((m) => {
        const after = step(p, m);
        const theirs = solution.nodes[m.child];
        const total = weight(p.reach[1 - me]);
        return {
          kind: after.line[p.line.length][0],
          to: m.to,
          play: m.play,
          // Compté depuis « se coucher », qui laisse la mise déjà faite.
          gain:
            m.type === 'fold'
              ? m.play.map(() => 0)
              : m.gain.map((g) => (g === null ? UNKNOWN : g + node.put[me])),
          next:
            theirs.kind === 'action'
              ? theirs
                  .moves!.map((x) => step(after, x))
                  .filter((x) => rank.has(x.id))
                  .map((x) => [
                    rank.get(x.id)!,
                    Math.round((weight(x.reach[1 - me]) / total) * 1e6),
                  ])
              : [],
        };
      }),
    };
  });
  const id = duel ? `flops-duel-${spot.stack / 100}` : `flops-${spot.id}`;
  return { id, players, button: duel ? 0 : 3, stack: spot.stack, nodes };
}

const tables = PREFLOP_SPOTS.flatMap((spot) => {
  if (spot.stack > DEEPEST) return [];
  const solution = JSON.parse(
    readFileSync(`src/strategy/data/preflop/${spot.id}.json`, 'utf8'),
  ) as PreflopSolution;
  if (solution.inside > GAP) {
    console.log(`${spot.id} : écart de ${solution.inside} centièmes de bb, écartée`);
    return [];
  }
  const table = flatten(spot, solution);
  console.log(`${table.id} : ${table.nodes.length} décisions`);
  return [table];
});
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/solveur.json`, JSON.stringify(tables));
