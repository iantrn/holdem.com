import type { Card } from '../domain/cards.ts';
import {
  decodeHands,
  decodeSpot,
  encodeProblem,
  type Problem,
  type Seat,
  type SolverHands,
  type Spot,
} from '../strategy/solver.ts';
import type { SolverCall } from './solver-module.ts';

/** Un calculateur : un worker dans l'application, un module chargé sur place dans les tests. */
export interface Calculator {
  call: (
    name: SolverCall,
    args?: number[],
    input?: Float32Array,
  ) => Promise<{ value: number; output: Float32Array }>;
  close: () => void;
}

export interface Progress {
  iterations: number;
  /** Écart à l'équilibre, en part du pot : ce que gagnerait en moyenne un adversaire parfait. */
  gap: number;
}

/** Ligne jouée : actions sur la rue de départ, puis chaque carte tombée et les actions qui suivent. */
export interface Line {
  actions: number[];
  streets: { card: Card; actions: number[] }[];
}

const AVERAGE = 0;
const BEST = 1;
/** Itérations entre deux mesures de l'écart, qui coûte autant qu'une itération. */
const BATCH = 10;

/** Mémoire nécessaire, en Mo, et nombre de branches à répartir. Ne réserve rien. */
export async function estimate(
  calculator: Calculator,
  problem: Problem,
): Promise<{ megabytes: number; branches: number }> {
  const { output } = await calculator.call('create', [], encodeProblem(problem));
  return { megabytes: output[0], branches: output[1] };
}

/**
 * Une résolution répartie. Le premier calculateur tient la rue de départ, tous se partagent les suites.
 * Chaque passe : arrivées à chaque tirage, réponses des branches en parallèle, conclusion.
 */
export class SolverSession {
  readonly hands: [SolverHands, SolverHands];
  progress: Progress = { iterations: 0, gap: Infinity };
  private stopping = false;
  private readonly problem: Problem;
  private readonly team: Calculator[];
  private readonly branches: number;

  private constructor(
    problem: Problem,
    team: Calculator[],
    branches: number,
    hands: [SolverHands, SolverHands],
  ) {
    this.problem = problem;
    this.team = team;
    this.branches = branches;
    this.hands = hands;
  }

  static async open(problem: Problem, team: Calculator[]): Promise<SolverSession> {
    const input = encodeProblem(problem);
    const made = await Promise.all(team.map((c) => c.call('create', [], input)));
    const branches = made[0].output[1];
    const hands = await Promise.all(
      [0, 1].map(async (p) => decodeHands((await team[0].call('hands', [p])).output)),
    );
    await team[0].call('open_trunk');
    await Promise.all(
      Array.from({ length: branches }, (_, i) => team[i % team.length].call('open_branch', [i])),
    );
    const session = new SolverSession(problem, team, branches, [hands[0], hands[1]]);
    for (const { path, strategy } of problem.locks) {
      const { id } = await session.look({ actions: path, streets: [] });
      const rows = Float32Array.from(strategy.flatMap((row) => [...row]));
      await team[0].call('lock', [id], rows);
    }
    return session;
  }

  /** Une passe pour un joueur. Rend son gain moyen. */
  private async pass(player: number, mode: number): Promise<number> {
    const [first] = this.team;
    const { output: reach } = await first.call('pass_start', [player, mode]);
    let sum: Float32Array = new Float32Array(0);
    if (this.branches) {
      const parts = await Promise.all(
        this.team.map((c) => c.call('pass_respond', [player, mode], reach)),
      );
      // Toujours dans l'ordre des branches : les arrondis, donc la solution, ne dépendent pas du
      // nombre de calculateurs.
      const size = parts[0].output.length / Math.ceil(this.branches / this.team.length);
      sum = new Float32Array(size);
      for (let b = 0; b < this.branches; b++) {
        const { output } = parts[b % this.team.length];
        const from = Math.floor(b / this.team.length) * size;
        for (let i = 0; i < size; i++) sum[i] += output[from + i];
      }
    }
    return (await first.call('pass_finish', [player, mode], sum)).value;
  }

  /** Itère jusqu'à l'écart visé, au nombre d'itérations ou à l'arrêt. Peut reprendre là où il en était. */
  async solve(
    target: number,
    limit: number,
    onProgress: (p: Progress) => void = () => {},
  ): Promise<Progress> {
    this.stopping = false;
    do {
      for (let i = 0; i < BATCH && !this.stopping && this.progress.iterations < limit; i++)
        await this.iterate();
      await this.measure();
      onProgress(this.progress);
    } while (!this.stopping && this.progress.gap > target && this.progress.iterations < limit);
    await this.price();
    return this.progress;
  }

  /**
   * Itère aussi longtemps que l'échéance le permet, mesure comprise. `now` : horloge en ms. `breathe` :
   * appelé à chaque itération, il laisse passer les messages et peut tout arrêter par une erreur.
   */
  async solveBy(
    deadline: number,
    target: number,
    now: () => number,
    breathe?: () => Promise<void> | void,
  ): Promise<Progress> {
    // Mesurer l'écart puis les gains coûte à peu près deux itérations.
    let longest = 0;
    let checked = 0;
    let gap = Infinity;
    do {
      const started = now();
      await this.iterate();
      await breathe?.();
      longest = Math.max(longest * 0.9, now() - started);
      // Sur un petit arbre, l'objectif est atteint bien avant l'échéance.
      if (this.progress.iterations >= checked * 1.5 + 20) {
        checked = this.progress.iterations;
        await this.measure();
        gap = this.progress.gap;
      }
    } while (gap > target && now() + 3.5 * longest < deadline);
    if (checked !== this.progress.iterations) await this.measure();
    await this.price();
    return this.progress;
  }

  private async iterate(): Promise<void> {
    const iterations = this.progress.iterations + 1;
    // Modes 2 et suivants : itération 1 et suivantes.
    await this.pass(0, iterations + 1);
    await this.pass(1, iterations + 1);
    this.progress = { ...this.progress, iterations };
  }

  private async measure(): Promise<void> {
    const sum = async (mode: number) => (await this.pass(0, mode)) + (await this.pass(1, mode));
    const { pot, rake, duel } = this.problem;
    const best = await sum(BEST);
    // Sans prélèvement ni prix de tournoi, les deux joueurs se partagent tout le pot.
    const shared = rake.rate > 0 || duel ? await sum(AVERAGE) : pot;
    this.progress = { ...this.progress, gap: Math.max(0, best - shared) / 2 / pot };
  }

  /** Garde les gains de la stratégie moyenne pour la lecture. */
  private async price(): Promise<void> {
    await this.team[0].call('keep_values');
    await this.pass(0, AVERAGE);
    await this.pass(1, AVERAGE);
  }

  stop(): void {
    this.stopping = true;
  }

  async look(line: Line): Promise<Spot> {
    const counts: [number, number] = [this.hands[0].cards.length, this.hands[1].cards.length];
    const start = await this.team[0].call(
      'look_at_trunk',
      [],
      Float32Array.from([line.actions.length, ...line.actions]),
    );
    const spot = decodeSpot(start.output, counts);
    if (!line.streets.length) return spot;
    const input = Float32Array.from([
      spot.id,
      ...spot.reach[0],
      ...spot.reach[1],
      line.streets.length,
      ...line.streets.flatMap((s) => [s.card, s.actions.length, ...s.actions]),
    ]);
    const answers = await Promise.all(this.team.map((c) => c.call('look_at_branch', [], input)));
    const found = answers.find((a) => a.value);
    if (!found) throw new Error('Cette ligne n’existe pas dans l’arbre calculé.');
    return decodeSpot(found.output, counts);
  }

  /** Équité exacte de chaque main de `player` contre la range adverse telle qu'elle arrive ici. */
  async equity(player: Seat, spot: Spot, line: Line): Promise<Float32Array> {
    const board = [...this.problem.board, ...line.streets.map((s) => s.card)];
    const input = Float32Array.from([board.length, ...board, ...spot.reach[1 - player]]);
    const calculator = this.team[player % this.team.length];
    return (await calculator.call('equities', [player], input)).output;
  }

  close(): void {
    this.stop();
    this.team.forEach((c) => c.close());
  }
}
