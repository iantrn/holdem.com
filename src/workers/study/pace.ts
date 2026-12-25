import type { Answer } from '../../strategy/situation.ts';
import type { Problem, Sizing, StreetSizes } from '../../strategy/solver.ts';
import { estimate, SolverSession } from '../solver-session.ts';
import type { Tools } from './stage.ts';

/** Temps de calcul accordé à une décision, lecture du résultat comprise. */
export const BUDGET = 700;
/** Lecture d'une rue après la dernière itération. */
export const READING = 40;
/** Mémoire qu'un calcul peut prendre, tous calculateurs réunis, en Mo. */
const MEMORY = 300;

const pot = (f: number[], raises: number[], allIn: boolean): StreetSizes => ({
  bets: f,
  raises,
  allIn,
});
const NONE = pot([], [], false);
const RIVER = pot([0.33, 0.75, 1.5], [0.6], true);

/**
 * Réglages du turn, du plus fidèle au plus léger : rivières gardées, mises, itérations sans lesquelles le
 * suivant vaut mieux. Pertes mesurées par `solver/examples/turn.rs`.
 */
const TURN: { rivers: number; turn: StreetSizes; river: StreetSizes; rounds: number }[] = [
  {
    rivers: 0,
    turn: pot([0.33, 0.75, 1.5], [0.6], true),
    river: pot([0.5, 1], [0.6], true),
    rounds: 45,
  },
  { rivers: 0, turn: pot([0.5, 1], [0.6], false), river: pot([0.75], [0.6], false), rounds: 45 },
  { rivers: 24, turn: pot([0.5, 1], [0.6], false), river: pot([0.75], [0.6], false), rounds: 45 },
  { rivers: 12, turn: pot([0.75], [0.6], false), river: pot([0.75], [0.6], false), rounds: 45 },
  { rivers: 6, turn: pot([0.75], [0.6], false), river: pot([0.75], [0.6], false), rounds: 18 },
  // Limité en profondeur : à la rivière, on abat sans plus miser. En dernier recours, c'est le pire.
  { rivers: 0, turn: pot([0.5, 1], [0.6], false), river: NONE, rounds: 0 },
];
/**
 * Turns et rivières gardés au flop, du plus fidèle au plus léger. Sous une vingtaine de tours, un grand jeu
 * vaut moins qu'un petit : pertes mesurées par `solver/examples/seconde.rs`, dans `docs/solver/DECISIONS.md`.
 */
const FLOP_SAMPLES: [number, number][] = [
  [16, 6],
  [12, 5],
  [10, 4],
  [8, 3],
  [6, 3],
  [4, 3],
  [4, 2],
  [3, 2],
];
const FLOP_ROUNDS = 24;
/** Un flop entier garde ses nombres sur 16 bits : deux fois plus de travail par octet. */
const workOf = (p: Problem, megabytes: number) => megabytes * (p.wide ? 1 : 2);

export const FLOP: Sizing = [
  pot([0.33], [0.6], false),
  pot([0.75], [0.6], false),
  pot([0.75], [0.6], false),
];

/** Problème de cette rue avec ces mises, avant d'en fixer la taille. */
type Fit = (sizes: Sizing, more?: Partial<Problem>) => Problem;

/** Choisit la taille d'un calcul à deux d'après la vitesse de l'appareil, apprise au fil des calculs. */
export class Pace {
  private readonly tools: Tools;
  /** Mégaoctets parcourus par milliseconde et par calculateur. */
  private speed: number | null;

  constructor(tools: Tools, speed: number | null) {
    this.tools = tools;
    this.speed = speed;
  }

  /** Vitesse de l'appareil sur un petit calcul du même genre, avant d'en choisir la taille. */
  private async calibrate(problem: Problem): Promise<number> {
    const { team, now, breathe } = this.tools;
    const { megabytes } = await estimate(team[0], problem);
    const session = await SolverSession.open(problem, team);
    const started = now();
    // L'échéance est déjà passée : un tour, puis la mesure de l'écart et des gains.
    await session.solveBy(started, 0, now, breathe);
    const each = (now() - started) / 4;
    return workOf(problem, megabytes) / Math.max(0.01, each * team.length);
  }

  /** `street` : 0 au flop. */
  async choose(
    fit: Fit,
    street: number,
    deadline: number,
  ): Promise<{ problem: Problem; depth: Answer['abstraction']['depth'] }> {
    if (street === 2) return { problem: fit([NONE, NONE, RIVER]), depth: 'fin' };
    const { team, now } = this.tools;
    const lightest = FLOP_SAMPLES[FLOP_SAMPLES.length - 1];
    const speed = (this.speed ??= await this.calibrate(
      street ? fit([NONE, FLOP[1], FLOP[2]], { sample: [0, 6] }) : fit(FLOP, { sample: lightest }),
    ));
    const time = deadline - now() - READING;
    const share = speed * team.length;
    if (street === 0) {
      const p = fit(FLOP, { sample: lightest });
      const { megabytes } = await estimate(team[0], p);
      // Les rivières font presque tout le travail : il suit leur nombre.
      const each = workOf(p, megabytes) / share / (lightest[0] * lightest[1]);
      const sample = FLOP_SAMPLES.find(([t, r]) => each * t * r * FLOP_ROUNDS < time) ?? lightest;
      return { problem: { ...p, sample }, depth: 'fin' };
    }
    let chosen = TURN[TURN.length - 1];
    for (const x of TURN) {
      const p = fit([NONE, x.turn, x.river], { sample: x.rivers ? [0, x.rivers] : null });
      const { megabytes } = await estimate(team[0], p);
      if (megabytes < MEMORY && (workOf(p, megabytes) / share) * x.rounds < time) {
        chosen = x;
        break;
      }
    }
    const problem = fit([NONE, chosen.turn, chosen.river], {
      sample: chosen.rivers ? [0, chosen.rivers] : null,
    });
    return { problem, depth: chosen.river === NONE ? 'sans-riviere' : 'fin' };
  }

  /** Retient la vitesse d'un calcul qui vient de finir : `each` millisecondes par tour. */
  learn(problem: Problem, megabytes: number, each: number): void {
    const speed = workOf(problem, megabytes) / Math.max(0.01, each * this.tools.team.length);
    this.speed = ((this.speed ?? speed) + speed) / 2;
  }
}
