import type { Card } from '../domain/cards.ts';
import {
  followFlop,
  narrowBy,
  nearestFlop,
  type FlopSpot,
  type FlopTable,
} from '../strategy/flop-table.ts';
import {
  answerFromTable,
  effectiveStack,
  nearestTable,
  walk,
  type PreflopTable,
  type TableFile,
} from '../strategy/preflop-table.ts';
import type { AskOptions } from '../strategy/duel.ts';
import { byRules, narrow } from '../strategy/rules.ts';
import {
  addGaps,
  COMBOS,
  comboIndex,
  distanceOf,
  GUESSED,
  keepSome,
  PAIRS,
  spread,
  without,
  type Answer,
  type Distance,
  type Gap,
  type Situation,
} from '../strategy/situation.ts';
import type { Problem, Seat, Sizing, SolverMove, StreetSizes } from '../strategy/solver.ts';
import {
  alive,
  decodeMove,
  decodeReplay,
  encodeActs,
  encodeMaybePrizes,
  encodeReplay,
  encodeSetup,
  postflopOrder,
  sameMove,
  type Replay,
  type TableState,
} from '../strategy/table.ts';
import { estimate, SolverSession, type Calculator } from './solver-session.ts';
import { readStreet, type StreetSolution } from './street.ts';

export interface TableIndex {
  /** Change avec le contenu des tables : une nouvelle version vide l'ancien cache. */
  version: string;
  preflop: TableFile[];
  flops: FlopSpot[];
}
/** D'où viennent les tables : le réseau et le cache dans l'application, le disque dans les tests. */
export interface Library {
  index: () => Promise<TableIndex>;
  preflop: (file: TableFile) => Promise<PreflopTable>;
  /** `null` : ce flop n'est pas dans la table. */
  flop: (spot: FlopSpot, flop: readonly Card[]) => Promise<FlopTable | null>;
}

export interface Reply {
  replay: Replay;
  /** `null` : plus personne n'a de décision à prendre. */
  answer: Answer | null;
  /** Temps de calcul, puis temps passé à attendre des tables, en millisecondes. */
  milliseconds: number;
  loading: number;
}

/** Temps de calcul accordé à une décision, lecture du résultat comprise. */
export const BUDGET = 700;
/** Lecture d'une rue après la dernière itération. */
const READING = 40;
/** Part du temps laissée aux rues précédentes quand elles restent à résoudre. */
const EARLIER = 0.4;
/** Mémoire qu'un calcul peut prendre, tous calculateurs réunis, en Mo. */
const MEMORY = 300;
/** Écart, en part du pot, sous lequel un calcul complet est dit résolu. */
const SOLVED = 0.01;
/** Écart visé : au-delà, l'écran ne montrerait pas de différence. */
const FINE = 0.001;

/** Tirages d'équité : pour relire une action passée, puis pour la décision étudiée. */
const DRAWS = { past: 250, first: 400, most: 6000 };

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

const FLOP: Sizing = [
  pot([0.33], [0.6], false),
  pot([0.75], [0.6], false),
  pot([0.75], [0.6], false),
];

/** Une rue déjà calculée : elle répond à toutes ses décisions et donne les ranges qui en sortent. */
interface Stage {
  /** Vrai si ses réponses chiffrent chaque action. */
  valued: boolean;
  /** Réponse à la décision qui suit `acts`. `null` : ces actions ne sont pas dans son arbre. */
  answer: (acts: readonly SolverMove[], state: TableState) => Answer | null;
  /** Ranges après `acts`, par place. `null` : même raison. */
  after: (acts: readonly SolverMove[]) => Map<number, Float32Array> | null;
  /** Écarts entre le coup et ce calcul, une fois `acts` jouées. */
  gaps: (acts: readonly SolverMove[]) => Gap[];
}
type Ranges = Map<number, Float32Array>;

/** Part donnée à une main que la stratégie n'amène pas ici : assez pour la chiffrer, trop peu pour peser. */
const GLIMPSE = 0.02;
/** Ajoute à la range la main à chiffrer. Vrai si elle n'y était pas. */
function show(ranges: Ranges, { seat, combo }: { seat: number; combo: number }): boolean {
  const range = ranges.get(seat);
  const least = range ? GLIMPSE * top(range) : 0;
  if (!range || range[combo] >= least) return false;
  ranges.set(
    seat,
    range.map((w, i) => (i === combo ? least : w)),
  );
  return true;
}
const top = (range: Float32Array) => range.reduce((m, x) => Math.max(m, x), 0);

export class Study {
  private readonly team: Calculator[];
  private readonly library: Library;
  private readonly now: () => number;
  private readonly breathe: () => Promise<void> | void;
  private readonly stages = new Map<string, Stage[]>();
  /** Mégaoctets parcourus par milliseconde et par calculateur, mesurés au fil des calculs. */
  private speed: number | null;

  constructor(
    team: Calculator[],
    library: Library,
    now: () => number,
    options: { breathe?: () => Promise<void> | void; speed?: number } = {},
  ) {
    this.team = team;
    this.library = library;
    this.now = now;
    this.breathe = options.breathe ?? (() => undefined);
    this.speed = options.speed ?? null;
  }

  async replay(s: Situation): Promise<Replay> {
    const input = encodeReplay(s.setup, s.prizes, s.board, s.acts);
    const { output } = await this.team[0].call('replay_table', [], input);
    const found = decodeReplay(output, s.setup.stacks.length, s.acts.length, s.prizes !== null);
    // Des actions sur une rue dont les cartes manquent : le coup s'arrête à la carte attendue.
    const blind = found.states.findIndex(
      (x) => x.phase === 'mises' && x.street > 0 && s.board.length < x.street + 2,
    );
    return blind < 0 ? found : this.replay({ ...s, acts: s.acts.slice(0, blind) });
  }

  /** Répond à la décision au bout de la ligne. */
  async ask(
    s: Situation,
    {
      budget = BUDGET,
      onReplay,
      ahead = [],
      seen,
    }: { budget?: number; onReplay?: (r: Replay) => void } & AskOptions = {},
  ): Promise<Reply> {
    const started = this.now();
    let loading = 0;
    const load = async <T>(work: Promise<T>): Promise<T> => {
      const from = this.now();
      const x = await work;
      loading += this.now() - from;
      return x;
    };
    const replay = await this.replay(s);
    onReplay?.(replay);
    const done = (answer: Answer | null): Reply => ({
      replay,
      answer,
      loading,
      milliseconds: this.now() - started - loading,
    });
    const { states } = replay;
    const state = states[states.length - 1];
    if (state.phase !== 'mises') return done(null);
    const index = await load(this.library.index());
    const file = nearestTable(index.preflop, s, effectiveStack(s, states));
    const table = file && (await load(this.library.preflop(file)));
    const path = table && walk(table, s, states);
    if (state.street === 0 && table && path?.node) {
      const answer = answerFromTable(table, s, state, path);
      if (answer) return done(answer);
    }
    // Une table qui n'a servi à rien n'a pas d'écart avec le coup.
    const gaps: Gap[] = path?.known ? [...path.gaps] : [];
    const seats = s.setup.stacks.map((_, i) => i);
    let ranges: Ranges = new Map(
      seats.map((i) => [i, spread(path?.ranges[i] ?? new Float32Array(169).fill(1))]),
    );
    try {
      const flop = states.findIndex((x) => x.street > 0);
      const preflop = flop < 0 ? s.acts.length : flop;
      for (let k = path?.known ?? 0; k < preflop; k++) {
        addGaps(gaps, [GUESSED]);
        ranges.set(
          states[k].toAct,
          narrow(await this.rules(s, states[k], ranges, DRAWS.past), s.acts[k]),
        );
      }
      if (state.street === 0)
        return done({
          ...(await this.rules(s, state, ranges, null, started + budget)),
          distance: measured(gaps),
        });

      for (let street = 1; street <= state.street; street++) {
        const from = states.findIndex((x) => x.street === street);
        const until = states.findIndex((x) => x.street > street);
        const acts = s.acts.slice(from, until < 0 ? undefined : until);
        const last = street === state.street;
        const left = started + loading + budget - this.now();
        const deadline = this.now() + (last ? left : (left * EARLIER) / (state.street - street));
        const board = s.board.slice(0, street + 2);
        ranges = new Map(
          alive(states[from]).map((i) => [i, without(ranges.get(i)!, board)] as const),
        );
        // Les rues passées restent celles que le bot a jouées : seule la rue notée reçoit la main à chiffrer.
        const shown = last && seen !== undefined && show(ranges, seen);
        const stage = await this.stage(
          s,
          states,
          from,
          last ? [...acts, ...ahead] : acts,
          board,
          ranges,
          `${file?.id}${shown ? ` ${seen.combo}` : ''}`,
          deadline,
          load,
          last && seen !== undefined,
          last ? state : null,
        );
        if (last) {
          const answer = stage.answer(acts, state);
          if (!answer) throw new Error('Cette ligne n’existe pas dans l’arbre calculé.');
          const range = keepSome(ranges.get(answer.seat)!, answer.range, gaps);
          addGaps(gaps, answer.distance?.gaps ?? []);
          return done({ ...answer, range, distance: measured(gaps) });
        }
        const before = ranges;
        ranges = new Map(
          [...stage.after(acts)!].map(([i, r]) => [i, keepSome(before.get(i)!, r, gaps)] as const),
        );
        addGaps(gaps, stage.gaps(acts));
      }
    } catch (e) {
      if (!(e instanceof Uncovered)) throw e;
    }
    return done(uncovered(state));
  }

  /** Rue déjà calculée qui contient ces actions, ou nouveau calcul. */
  private async stage(
    s: Situation,
    states: TableState[],
    from: number,
    acts: SolverMove[],
    board: Card[],
    ranges: Ranges,
    table: string,
    deadline: number,
    load: <T>(work: Promise<T>) => Promise<T>,
    valued: boolean,
    /** Décision à lire au bout de ces actions. `null` : la rue est finie, seules ses ranges servent. */
    wanted: TableState | null,
  ): Promise<Stage> {
    const key = JSON.stringify([table, s.format, s.setup, s.prizes, board, s.acts.slice(0, from)]);
    const known = this.stages.get(key) ?? [];
    // Une table peut suivre la ligne jusqu'à une décision qu'elle n'a pas.
    const holds = (x: Stage | null) => (wanted ? x?.answer(acts, wanted) : x?.after(acts));
    const hit = known.find((x) => (x.valued || !valued) && holds(x));
    if (known.length) {
      // Dernière rue servie, dernière à sortir.
      this.stages.delete(key);
      this.stages.set(key, known);
    }
    if (hit) return hit;
    if ([...ranges.values()].some((r) => !(top(r) > 0))) throw new Uncovered();
    const start = states[from];
    const players = [...ranges.keys()];
    let made: Stage;
    if (players.length === 2) {
      const [leader, order] = this.roles(s, states, from, players);
      const pair = order.map((i) => ranges.get(i)!) as [Float32Array, Float32Array];
      const ready =
        board.length === 3 && !valued
          ? await this.fromFlops(s, start, order, leader, pair, acts, board, load)
          : null;
      made =
        ready && holds(ready)
          ? ready
          : await this.duel(s, start, order, leader, pair, acts, board, deadline);
    } else if (players.length === 3)
      made = await this.street(s, from, players, ranges, acts, board, deadline);
    else made = await this.byEquity(s, states, from, acts, ranges, deadline);
    // Quelques rues suffisent pour avancer et reculer dans un coup. Une main se relit avec les calculs que le
    // bot a joués : seule la rue la plus ancienne sort.
    this.stages.set(key, [...known, made]);
    if (this.stages.size > 40) this.stages.delete(this.stages.keys().next().value!);
    return made;
  }

  /** Dernier à avoir misé avant cette rue, puis les deux places, hors de position d'abord. */
  private roles(
    s: Situation,
    states: TableState[],
    from: number,
    players: number[],
  ): [Seat | null, [number, number]] {
    const { button, stacks } = s.setup;
    const order = postflopOrder(players, button, stacks.length) as [number, number];
    let leader: Seat | null = null;
    for (let k = 0; k < from; k++) {
      if (states[k].street !== states[from].street - 1) continue;
      if (s.acts[k].type === 'bet') leader = order.indexOf(states[k].toAct) as Seat;
    }
    return [leader !== null && leader < 0 ? null : leader, order];
  }

  /** Flop résolu d'avance le plus proche. `null` : aucun ne ressemble assez. */
  private async fromFlops(
    s: Situation,
    start: TableState,
    order: [number, number],
    leader: Seat | null,
    ranges: [Float32Array, Float32Array],
    acts: SolverMove[],
    board: Card[],
    load: <T>(work: Promise<T>) => Promise<T>,
  ): Promise<Stage | null> {
    const stack = Math.min(...order.map((i) => start.seats[i].stack));
    const { flops } = await load(this.library.index());
    const near = s.prizes ? null : nearestFlop(flops, { pot: start.pot, stack, leader, ranges });
    const table = near && (await load(this.library.flop(near.spot, board)));
    if (!near || !table) return null;
    const { spot } = near;
    const silent = table.nodes[0].player === 1;
    const walkTo = (whole: readonly SolverMove[]) => {
      const line = withoutForcedCheck(whole, silent);
      const found = line && followFlop(table, spot, start.pot, line);
      return found?.path.length === line?.length ? found : null;
    };
    if (!walkTo(acts)) return null;
    return {
      valued: false,
      gaps: (line) => [...near.gaps, ...(walkTo(line)?.gaps ?? [])],
      after: (line) => {
        const found = walkTo(line);
        if (!found) return null;
        const out: Ranges = new Map(order.map((i, p) => [i, ranges[p]]));
        for (const { node, move } of found.path) {
          const seat = order[table.nodes[node].player];
          out.set(seat, narrowBy(out.get(seat)!, table.play(node)[move]));
        }
        return out;
      },
      answer: (line, state) => {
        if (silent && !line.length)
          return forcedCheck(state, ranges[0], {
            label: 'precalcule',
            method: 'table-flop',
            gap: { value: spot.gap, of: 'pot' },
            iterations: spot.iterations,
            abstraction: { hands: COMBOS, bets: [], sample: spot.sample, depth: 'fin' },
            distance: distanceOf(near.gaps),
            deadCards: false,
          });
        const found = walkTo(line);
        if (found?.node == null) return null;
        const { moves } = table.nodes[found.node];
        const scale = start.pot / spot.pot;
        let range = ranges[order.indexOf(state.toAct)];
        for (const { node, move } of found.path)
          if (order[table.nodes[node].player] === state.toAct)
            range = narrowBy(range, table.play(node)[move]);
        return {
          ...merge(
            moves.map((m) => playable(m, state, m.type === 'bet' ? m.to * scale : 0, stack)),
            table.play(found.node),
          ),
          seat: state.toAct,
          range,
          gains: null,
          label: 'precalcule',
          method: 'table-flop',
          gap: { value: spot.gap, of: 'pot' },
          iterations: spot.iterations,
          abstraction: { hands: COMBOS, bets: [0.33, 0.75], sample: spot.sample, depth: 'fin' },
          distance: distanceOf([...near.gaps, ...found.gaps]),
          deadCards: false,
        };
      },
    };
  }
  /** Résout en direct une rue à deux et ce qui la suit. */
  /** Vitesse de l'appareil sur un petit calcul du même genre, avant d'en choisir la taille. */
  private async calibrate(problem: Problem): Promise<number> {
    const { megabytes } = await estimate(this.team[0], problem);
    const session = await SolverSession.open(problem, this.team);
    const started = this.now();
    // L'échéance est déjà passée : un tour, puis la mesure de l'écart et des gains.
    await session.solveBy(started, 0, this.now, this.breathe);
    const each = (this.now() - started) / 4;
    return workOf(problem, megabytes) / Math.max(0.01, each * this.team.length);
  }

  private async duel(
    s: Situation,
    start: TableState,
    order: [number, number],
    leader: Seat | null,
    ranges: [Float32Array, Float32Array],
    acts: SolverMove[],
    board: Card[],
    deadline: number,
  ): Promise<Stage> {
    const stack = Math.min(...order.map((i) => start.seats[i].stack));
    const street = board.length - 3;
    // Le joueur hors de position peut avoir misé dans le relanceur : son arbre doit le permettre.
    const donk = street > 0 || acts[0]?.type === 'bet';
    const base: Problem = {
      board,
      ranges: [toCombos(ranges[0]), toCombos(ranges[1])],
      pot: start.pot,
      stack,
      sizes: [FLOP, FLOP],
      // Toujours une relance de plus que celles déjà faites.
      maxRaises: Math.max(street ? 3 : 2, acts.filter((x) => x.type === 'bet').length + 1),
      donk,
      leader,
      rake: { rate: s.setup.rake.rate, cap: s.setup.rake.cap },
      sample: null,
      locks: [],
      wide: street > 0,
      allInFrom: 0.67,
      duel: s.prizes
        ? {
            setup: s.setup,
            prizes: s.prizes,
            stacks: start.seats.map((x) => x.stack),
            seats: order,
          }
        : undefined,
    };
    const fit = (sizes: Sizing, more: Partial<Problem> = {}) =>
      withRealBets({ ...base, ...more, sizes: [sizes, sizes] }, acts);
    let problem: Problem;
    let depth: Answer['abstraction']['depth'] = 'fin';
    if (street === 2) problem = fit([NONE, NONE, RIVER]);
    else {
      const lightest = FLOP_SAMPLES[FLOP_SAMPLES.length - 1];
      const speed = (this.speed ??= await this.calibrate(
        street
          ? fit([NONE, FLOP[1], FLOP[2]], { sample: [0, 6] })
          : fit(FLOP, { sample: lightest }),
      ));
      const time = deadline - this.now() - READING;
      const share = speed * this.team.length;
      if (street === 0) {
        const p = fit(FLOP, { sample: lightest });
        const { megabytes } = await estimate(this.team[0], p);
        // Les rivières font presque tout le travail : il suit leur nombre.
        const each = workOf(p, megabytes) / share / (lightest[0] * lightest[1]);
        const sample = FLOP_SAMPLES.find(([t, r]) => each * t * r * FLOP_ROUNDS < time) ?? lightest;
        problem = { ...p, sample };
      } else {
        let chosen = TURN[TURN.length - 1];
        for (const x of TURN) {
          const p = fit([NONE, x.turn, x.river], { sample: x.rivers ? [0, x.rivers] : null });
          const { megabytes } = await estimate(this.team[0], p);
          if (megabytes < MEMORY && (workOf(p, megabytes) / share) * x.rounds < time) {
            chosen = x;
            break;
          }
        }
        problem = fit([NONE, chosen.turn, chosen.river], {
          sample: chosen.rivers ? [0, chosen.rivers] : null,
        });
        if (chosen.river === NONE) depth = 'sans-riviere';
      }
    }
    const opened = this.now();
    const team = street === 2 ? [this.team[0]] : this.team;
    const { megabytes } = await estimate(team[0], problem);
    const session = await SolverSession.open(problem, team);
    const begun = this.now();
    const progress = await session.solveBy(deadline - READING, FINE, this.now, this.breathe);
    const each = (this.now() - begun) / (progress.iterations + 3);
    // Mesuré sur les calculs partagés seulement : une rivière ne dit rien du travail en équipe.
    if (street < 2 && begun > opened) {
      const speed = workOf(problem, megabytes) / Math.max(0.01, each * team.length);
      this.speed = ((this.speed ?? speed) + speed) / 2;
    }
    const solved = await readStreet(session, problem);
    const complete = depth === 'fin' && !problem.sample;
    const label = complete && progress.gap <= SOLVED ? 'resolu' : 'approximation';
    return duelStage(solved, order, stack, {
      label,
      method: 'duel',
      gap: { value: progress.gap, of: 'pot' },
      iterations: progress.iterations,
      abstraction: {
        hands: COMBOS,
        bets: problem.sizes[0][street].bets,
        sample: problem.sample,
        depth,
      },
      distance: null,
      deadCards: false,
    });
  }

  /** Une rue à trois : après elle, plus personne ne mise. */
  private async street(
    s: Situation,
    from: number,
    players: number[],
    ranges: Ranges,
    acts: SolverMove[],
    board: Card[],
    deadline: number,
  ): Promise<Stage> {
    const calculator = this.team[0];
    const bets = [0.5, 1];
    const input = Float32Array.from([
      ...encodeSetup(s.setup),
      ...encodeMaybePrizes(s.prizes),
      board.length,
      ...board,
      ...encodeActs(s.acts.slice(0, from)),
      ...encodeActs(acts),
      ...[bets.length, ...bets, 1, 0.75, 2],
      players.length,
      ...players.flatMap((i) => [COMBOS, ...ranges.get(i)!]),
    ]);
    await calculator.call('street_open', [7], input);
    let deals = 0;
    let size = 500;
    let longest = 0;
    while (deals === 0 || this.now() + 1.5 * longest < deadline - READING) {
      const at = this.now();
      await calculator.call('street_step', [size]);
      deals += size;
      const took = this.now() - at;
      longest = Math.max(took, longest);
      // Des paquets d'environ 25 ms : assez pour ne pas compter, trop peu pour dépasser.
      if (took < 15) size *= 2;
      await this.breathe();
    }
    type Look = { seat: number; moves: SolverMove[]; rows: Float32Array[] };
    const looks = new Map<string, Look>();
    const visit = async (line: SolverMove[]): Promise<void> => {
      let found: Float32Array;
      try {
        found = (await calculator.call('street_look', [], Float32Array.from(encodeActs(line))))
          .output;
      } catch {
        return;
      }
      const count = found[1];
      const moves = Array.from({ length: count }, (_, a) =>
        decodeMove(found[2 + 2 * a], found[3 + 2 * a]),
      );
      const at = 2 + 2 * count;
      const rows = moves.map((_, a) => found.slice(at + a * COMBOS, at + (a + 1) * COMBOS));
      looks.set(JSON.stringify(line), { seat: found[0], moves, rows });
      for (const m of moves) await visit([...line, m]);
    };
    await visit([]);
    const after = (line: readonly SolverMove[]): Ranges | null => {
      const out = new Map(ranges);
      for (let k = 0; k < line.length; k++) {
        const look = looks.get(JSON.stringify(line.slice(0, k)));
        const a = look?.moves.findIndex((m) => sameMove(m, line[k])) ?? -1;
        if (!look || a < 0) return null;
        out.set(
          look.seat,
          out.get(look.seat)!.map((w, i) => w * look.rows[a][i]),
        );
      }
      return out;
    };
    return {
      valued: false,
      gaps: () => [GUESSED],
      after,
      answer: (line, state) => {
        const look = looks.get(JSON.stringify(line));
        const arrived = after(line);
        if (!look || !arrived) return null;
        return {
          seat: state.toAct,
          moves: look.moves,
          play: look.rows,
          range: arrived.get(state.toAct)!,
          gains: null,
          label: 'sans-garantie',
          method: 'rue',
          gap: null,
          iterations: deals,
          abstraction: { hands: 48, bets, sample: null, depth: 'rue' },
          distance: null,
          deadCards: false,
        };
      },
    };
  }

  /** Quatre joueurs ou plus : règles d'équité, décision par décision. */
  private async byEquity(
    s: Situation,
    states: TableState[],
    from: number,
    acts: SolverMove[],
    ranges: Ranges,
    deadline: number,
  ): Promise<Stage> {
    const now = new Map(ranges);
    for (const [k, act] of acts.entries()) {
      const state = states[from + k];
      now.set(state.toAct, narrow(await this.rules(s, state, now, DRAWS.past), act));
      await this.breathe();
    }
    const state = states[from + acts.length];
    const same = JSON.stringify(acts);
    const answer =
      state.phase === 'mises' && state.street === states[from].street
        ? await this.rules(s, state, now, null, deadline)
        : null;
    return {
      valued: false,
      gaps: () => [GUESSED],
      after: (line) => (JSON.stringify(line) === same ? now : null),
      answer: (line) => (JSON.stringify(line) === same ? answer : null),
    };
  }

  /** Conseil des règles pour une décision. `draws` : tirages, ou autant que l'échéance le permet. */
  private async rules(
    s: Situation,
    state: TableState,
    ranges: Ranges,
    draws: number | null,
    deadline = 0,
  ): Promise<Answer> {
    const { setup } = s;
    const me = state.toAct;
    const board = s.board.slice(0, state.street ? state.street + 2 : 0);
    let others = alive(state).filter((i) => i !== me);
    let extra = 0;
    if (state.street === 0) {
      // Avant le flop, seuls ceux qui ont payé comptent, et un quart de ceux qui doivent encore parler.
      const blinds = state.seats.map((x, i) => x.bet > 0 && isBlind(s, i) && x.bet <= setup.big);
      const paid = others.filter((i) => state.seats[i].bet > 0 && !blinds[i]);
      extra = Math.max(paid.length ? 0 : 1, Math.round((others.length - paid.length) / 4));
      others = paid;
    }
    const rivals = [
      ...others.map((i) => without(ranges.get(i)!, board)),
      ...Array.from({ length: extra }, () => spread(LOOSE)),
    ];
    const input = Float32Array.from([
      board.length,
      ...board,
      rivals.length,
      ...rivals.flatMap((r) => [COMBOS, ...r]),
    ]);
    const roll = async (count: number, seed: number) => {
      try {
        return (await this.team[0].call('table_odds', [count, seed], input)).output;
      } catch {
        throw new Uncovered();
      }
    };
    const begun = this.now();
    let samples = draws ?? DRAWS.first;
    let equity = await roll(samples, 11);
    if (draws === null) {
      const each = Math.max(1e-3, (this.now() - begun) / samples);
      const more = Math.min(DRAWS.most, Math.floor((deadline - this.now() - 20) / each / 1.3));
      if (more > samples) {
        await this.breathe();
        equity = await roll((samples = more), 12);
      }
    }
    const order = postflopOrder([me, ...others], setup.button, setup.stacks.length);
    return byRules({
      state,
      equity,
      range: without(ranges.get(me)!, board),
      rivals: rivals.length,
      inPosition: order[order.length - 1] === me,
      big: setup.big,
      samples,
      lastStreet: state.street === 3,
    });
  }
}

class Uncovered extends Error {}
const measured = (gaps: Gap[]): Distance | null =>
  gaps.some((g) => g.from !== g.to) ? distanceOf(gaps) : null;
/** Aucune méthode ne parle de cette décision : les actions permises, sans fréquence. */
const uncovered = (state: TableState): Answer => ({
  seat: state.toAct,
  moves: [
    { type: state.legal.check ? 'check' : 'fold' },
    ...(state.legal.check ? [] : [{ type: 'call' } as const]),
  ],
  play: [],
  range: new Float32Array(COMBOS),
  gains: null,
  label: 'non-couvert',
  method: 'regles',
  gap: null,
  iterations: 0,
  abstraction: { hands: 0, bets: [], sample: null, depth: 'rue' },
  distance: null,
  deadCards: false,
});

/** Range supposée d'un joueur qui n'a pas encore parlé et qui entrera dans le coup : 40 % des mains. */
const LOOSE = Float32Array.from({ length: 169 }, (_, c) => {
  const [row, col] = [Math.floor(c / 13), c % 13];
  const high = Math.min(row, col);
  const low = Math.max(row, col);
  const suited = col > row;
  if (row === col) return 1;
  return high === 0 || low <= (suited ? 7 : 5) || (suited && low - high <= 2 && low < 10) ? 1 : 0;
});
const isBlind = (s: Situation, seat: number): boolean => {
  const { button, stacks } = s.setup;
  const after = (seat - button + stacks.length) % stacks.length;
  return stacks.length === 2 || after === 1 || after === 2;
};

/** Range sous la forme du solveur. Une main cent fois plus rare que les autres n'y pèse rien : elle sort. */
function toCombos(range: Float32Array): Problem['ranges'][0] {
  const most = top(range);
  const kept = PAIRS.flatMap((_, i) => (range[i] > most * 0.01 ? [i] : []));
  return {
    a: Uint8Array.from(kept, (i) => PAIRS[i][0]),
    b: Uint8Array.from(kept, (i) => PAIRS[i][1]),
    weight: Float64Array.from(kept, (i) => range[i] / most),
  };
}

/**
 * Remplace, sur la rue jouée, la taille la plus proche par celle qui a vraiment été misée : l'arbre garde
 * sa taille et contient le coup réel.
 */
export function withRealBets(p: Problem, acts: readonly SolverMove[]): Problem {
  const street = p.board.length - 3;
  const put = [0, 0];
  /** Tailles déjà remplacées, à garder si le même joueur relance encore : mises, puis relances. */
  const real = [0, 1].map(() => ({ bets: new Set<number>(), raises: new Set<number>() }));
  const sizes = p.sizes.map((s) => s.map((x) => ({ ...x }))) as [Sizing, Sizing];
  let player = 0;
  let { allInFrom } = p;
  for (const act of acts) {
    const facing = Math.max(...put);
    const call = facing - put[player];
    if (act.type === 'bet' && act.to < p.stack) {
      const size = (act.to - facing) / (p.pot + put[0] + put[1] + call);
      const own = sizes[player as Seat][street];
      const kind = call > 0 || facing > 0 ? 'raises' : 'bets';
      const list = own[kind];
      const done = real[player][kind];
      const far = (x: number) => (done.has(x) ? Infinity : Math.abs(Math.log(x / size)));
      const near = list.reduce((b, x, i) => (far(x) < far(list[b]) ? i : b), 0);
      const free = list.length > 0 && far(list[near]) < Infinity;
      const next = done.has(size)
        ? list
        : free
          ? list.map((x, i) => (i === near ? size : x))
          : [...list, size];
      done.add(size);
      own[kind] = next;
      // Une mise presque à tapis doit rester une mise.
      allInFrom = Math.max(allInFrom ?? 0, Math.min(1, act.to / p.stack + 0.001));
      put[player] = act.to;
    } else if (act.type === 'bet') {
      sizes[player as Seat][street].allIn = true;
      put[player] = p.stack;
    } else if (act.type === 'call') put[player] = facing;
    player = 1 - player;
  }
  return { ...p, sizes, allInFrom };
}

/** Action du calcul ramenée aux montants permis dans le coup. */
function playable(m: SolverMove, state: TableState, to: number, stack: number): SolverMove {
  if (m.type !== 'bet') return m;
  if (!state.legal.raise) return { type: 'call' };
  const [low, high] = state.legal.raise;
  // À tapis dans le calcul : le tapis effectif. L'adversaire court déjà engagé, la relance permise peut le
  // dépasser : le surplus revient, c'est le même coup.
  return {
    type: 'bet',
    to:
      Math.round(to) >= stack
        ? Math.max(low, Math.min(stack, high))
        : Math.max(low, Math.min(high, Math.round(to))),
  };
}
/** Deux actions qui reviennent au même après arrondi n'en font qu'une. */
function merge(
  moves: SolverMove[],
  play: Float32Array[],
): { moves: SolverMove[]; play: Float32Array[] } {
  const out: { moves: SolverMove[]; play: Float32Array[] } = { moves: [], play: [] };
  moves.forEach((m, a) => {
    const same = out.moves.findIndex((x) => sameMove(x, m));
    if (same < 0) {
      out.moves.push(m);
      out.play.push(play[a]);
    } else out.play[same] = out.play[same].map((x, i) => x + play[a][i]);
  });
  return out;
}

type Facts = Omit<Answer, 'seat' | 'moves' | 'play' | 'range' | 'gains'>;
/**
 * Au flop, l'arbre ne laisse pas le joueur hors de position miser dans le dernier relanceur : sa parole est
 * forcée, et le calcul commence après elle.
 */
const forcedCheck = (state: TableState, range: Float32Array, facts: Facts): Answer => ({
  ...facts,
  seat: state.toAct,
  moves: [{ type: 'check' }],
  play: [new Float32Array(COMBOS).fill(1)],
  range,
  gains: null,
});
const withoutForcedCheck = (line: readonly SolverMove[], silent: boolean) =>
  !silent || !line.length ? line : line[0].type === 'check' ? line.slice(1) : null;

/** Lecture d'une rue résolue à deux, dans les places et les mains de la table. */
function duelStage(
  solved: StreetSolution,
  order: [number, number],
  stack: number,
  facts: Facts,
): Stage {
  const { spots, hands } = solved;
  const silent = spots['']?.decision?.player === 1;
  const follow = (whole: readonly SolverMove[]): string | null => {
    const ranks: number[] = [];
    const line = withoutForcedCheck(whole, silent);
    if (!line) return null;
    for (const act of line) {
      const { decision } = spots[ranks.join('.')] ?? {};
      const wanted = act.type === 'bet' && act.to >= stack ? { ...act, to: stack } : act;
      const moves = decision?.moves ?? [];
      // Un arrondi d'un centième de grosse blinde ne change pas de ligne. La mise exacte passe d'abord :
      // deux tailles de l'arbre peuvent n'avoir que cet écart.
      const near = (m: SolverMove) =>
        m.type === 'bet' && wanted.type === 'bet' && Math.abs(m.to - wanted.to) <= 1;
      const exact = moves.findIndex((m) => sameMove(m, wanted));
      const a = exact < 0 ? moves.findIndex(near) : exact;
      if (a < 0) return null;
      ranks.push(a);
    }
    return ranks.join('.');
  };
  const place = [0, 1].map((p) => hands[p].cards.map(([a, b]) => comboIndex(a, b)));
  const wide = (row: Float32Array, p: number, blank: number, shift = 0) => {
    const out = new Float32Array(COMBOS).fill(blank);
    row.forEach((x, i) => (out[place[p][i]] = x + shift));
    return out;
  };
  return {
    valued: true,
    gaps: () => [],
    after: (line) => {
      const key = follow(line);
      const spot = key === null ? undefined : spots[key];
      return spot ? new Map(order.map((i, p) => [i, wide(spot.reach[p], p, 0)])) : null;
    },
    answer: (line, state) => {
      if (silent && !line.length) return forcedCheck(state, wide(spots[''].reach[0], 0, 0), facts);
      const key = follow(line);
      const spot = key === null ? undefined : spots[key];
      const d = spot?.decision;
      if (!spot || !d) return null;
      return {
        ...facts,
        seat: state.toAct,
        moves: d.moves.map((m) => playable(m, state, m.type === 'bet' ? m.to : 0, stack)),
        play: d.strategy.map((row) => wide(row, d.player, NaN)),
        range: wide(spot.reach[d.player], d.player, 0),
        gains: d.gains.map((row) => wide(row, d.player, NaN, spot.put[d.player])),
      };
    },
  };
}
