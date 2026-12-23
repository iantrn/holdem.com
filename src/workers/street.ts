import type { Card } from '../domain/cards.ts';
import type { Combos } from '../strategy/ranges.ts';
import type { Problem, Seat, SolverHands, Spot } from '../strategy/solver.ts';
import { estimate, SolverSession, type Calculator, type Line } from './solver-session.ts';

/**
 * Une rue résolue, prête à lire sans calculateur : toutes ses décisions et ses fins. La rue suivante
 * se résout quand on y arrive, avec les ranges qui l'atteignent.
 */
export interface StreetSolution {
  problem: Problem;
  hands: [SolverHands, SolverHands];
  iterations: number;
  gap: number;
  /** Par suite d'actions, « 0.1.2 ». */
  spots: Record<string, Spot>;
}

/** Turns et rivières gardés, du plus fidèle au plus rapide. */
const SAMPLES: [number, number][] = [
  [24, 12],
  [16, 8],
  [16, 6],
  [12, 5],
  [10, 4],
  [8, 3],
  [6, 3],
  [4, 3],
];
/** Mémoire qu'un calculateur parcourt en une itération sans dépasser l'échéance, en Mo. */
const MEGABYTES_EACH = 4;

/** Allège un flop pour que son calcul tienne en une seconde sur `workers` calculateurs. */
export async function lighten(
  calculator: Calculator,
  problem: Problem,
  workers: number,
): Promise<Problem> {
  if (problem.board.length > 3) return problem;
  const fits = async (p: Problem) =>
    (await estimate(calculator, p)).megabytes <= MEGABYTES_EACH * workers;
  if (await fits(problem)) return problem;
  for (const sample of SAMPLES)
    if (await fits({ ...problem, sample })) return { ...problem, sample };
  return { ...problem, sample: SAMPLES[SAMPLES.length - 1] };
}

/** Lit toutes les décisions de la rue de départ d'une résolution. */
export async function readStreet(
  session: SolverSession,
  problem: Problem,
): Promise<StreetSolution> {
  const spots: Record<string, Spot> = {};
  const visit = async (actions: number[]): Promise<void> => {
    const spot = await session.look({ actions, streets: [] });
    spots[actions.join('.')] = spot;
    for (let i = 0; i < (spot.decision?.moves.length ?? 0); i++) await visit([...actions, i]);
  };
  await visit([]);
  const { iterations, gap } = session.progress;
  return { problem, hands: session.hands, iterations, gap, spots };
}

/** Résout une rue avant l'échéance. */
export async function solveStreet(
  problem: Problem,
  team: Calculator[],
  options: { deadline: number; target: number; now: () => number },
): Promise<StreetSolution> {
  const light = await lighten(team[0], problem, team.length);
  // Une rivière est trop petite pour être partagée.
  const session = await SolverSession.open(light, light.board.length === 5 ? [team[0]] : team);
  await session.solveBy(options.deadline, options.target, options.now);
  return readStreet(session, light);
}

const combosOf = (hands: SolverHands, reach: Float32Array, card: Card): Combos => {
  const top = reach.reduce((x, y) => Math.max(x, y), 0);
  const kept = hands.cards.flatMap((h, i) =>
    h.includes(card) || !(reach[i] > top * 1e-3) ? [] : [i],
  );
  return {
    a: Uint8Array.from(kept, (i) => hands.cards[i][0]),
    b: Uint8Array.from(kept, (i) => hands.cards[i][1]),
    // La plus fréquente pèse 1 : une ligne rare se résout aussi bien qu'une autre.
    weight: Float64Array.from(kept, (i) => reach[i] / top),
  };
};

/** Problème de la rue suivante, quand `card` tombe sur la fin de rue `spot`. */
export function nextProblem(street: StreetSolution, path: readonly number[], card: Card): Problem {
  const { problem, hands, spots } = street;
  const spot = spots[path.join('.')];
  const ranges = [0, 1].map((p) => combosOf(hands[p], spot.reach[p], card));
  if (ranges.some((r) => !r.a.length))
    throw new Error(
      'Aucune main n’arrive ici dans cette solution : il n’y a rien à résoudre. Revenez d’un pas.',
    );
  // Dernier à avoir misé sur cette rue ; personne si elle s'est jouée parole, parole.
  let leader: Seat | null = null;
  path.forEach((a, i) => {
    const { player, moves } = spots[path.slice(0, i).join('.')].decision!;
    if (moves[a].type === 'bet') leader = player;
  });
  return {
    ...problem,
    board: [...problem.board, card],
    ranges: [ranges[0], ranges[1]],
    pot: problem.pot + 2 * spot.put[0],
    stack: problem.stack - spot.put[0],
    leader,
    sample: null,
    locks: [],
  };
}

/** Remet un nœud d'une rue suivante dans le repère de la première : mains, jetons et gains. */
function lift(
  spot: Spot,
  from: [SolverHands, SolverHands],
  to: [SolverHands, SolverHands],
  put: number,
  scale: [number, number],
): Spot {
  const place = [0, 1].map((p) => {
    const at = new Map(to[p].cards.map((h, i) => [h[0] * 52 + h[1], i]));
    return from[p].cards.map((h) => at.get(h[0] * 52 + h[1])!);
  });
  const spread = (row: Float32Array, p: Seat, blank: number, f: (x: number) => number) => {
    const out = new Float32Array(to[p].cards.length).fill(blank);
    row.forEach((x, i) => (out[place[p][i]] = f(x)));
    return out;
  };
  const { decision: d } = spot;
  return {
    ...spot,
    put: [spot.put[0] + put, spot.put[1] + put],
    reach: [
      spread(spot.reach[0], 0, 0, (x) => x * scale[0]),
      spread(spot.reach[1], 1, 0, (x) => x * scale[1]),
    ],
    decision: d && {
      ...d,
      strategy: d.strategy.map((row) => spread(row, d.player, 0, (x) => x)),
      // Un gain se compte depuis le début du calcul : les jetons des rues passées sont déjà dehors.
      gains: d.gains.map((row) => spread(row, d.player, NaN, (x) => x - put)),
      other: spread(d.other, (1 - d.player) as Seat, NaN, (x) => x - put),
    },
  };
}

/** Lecture d'un nœud, quelle que soit la façon dont il a été calculé. */
export interface Reading {
  spot: Spot;
  /** Calcul dont vient ce nœud : écart et cartes gardées. */
  gap: number;
  sample: [number, number] | null;
}

/** Suit une ligne en résolvant chaque rue quand on y arrive. Garde les rues déjà résolues. */
export class StreetReader {
  readonly root: StreetSolution;
  private readonly solve: (p: Problem) => Promise<StreetSolution>;
  private readonly streets = new Map<string, Promise<StreetSolution>>();

  constructor(root: StreetSolution, solve: (p: Problem) => Promise<StreetSolution>) {
    this.root = root;
    this.solve = solve;
  }

  async look(line: Line): Promise<Reading> {
    let street = this.root;
    let actions = line.actions;
    let put = 0;
    const scale: [number, number] = [1, 1];
    let key = '';
    for (const next of line.streets) {
      const end = street.spots[actions.join('.')];
      if (end?.kind !== 'chance') throw new Error('Cette ligne n’existe pas dans l’arbre calculé.');
      key += `${actions.join('.')}/${next.card}/`;
      for (const p of [0, 1] as const) scale[p] *= Math.max(...end.reach[p], 1e-30);
      put += end.put[0];
      let solved = this.streets.get(key);
      if (!solved) {
        solved = this.solve(nextProblem(street, actions, next.card));
        this.streets.set(key, solved);
        const failed = key;
        solved.catch(() => this.streets.delete(failed));
      }
      street = await solved;
      actions = next.actions;
    }
    const spot = street.spots[actions.join('.')];
    if (!spot) throw new Error('Cette ligne n’existe pas dans l’arbre calculé.');
    return {
      spot: street === this.root ? spot : lift(spot, street.hands, this.root.hands, put, scale),
      gap: street.gap,
      sample: street.problem.sample,
    };
  }
}
