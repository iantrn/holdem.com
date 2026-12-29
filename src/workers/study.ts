import type { AskOptions } from '../strategy/duel.ts';
import {
  addGaps,
  COMBOS,
  distanceOf,
  keepSome,
  without,
  type Answer,
  type Distance,
  type Gap,
  type Situation,
} from '../strategy/situation.ts';
import {
  alive,
  decodeReplay,
  encodeReplay,
  type Replay,
  type TableState,
} from '../strategy/table.ts';
import type { Calculator } from './solver-session.ts';
import { pairOf, solveDuel } from './study/duel.ts';
import { byEquity, ruled } from './study/equity.ts';
import { readFlop } from './study/flops.ts';
import { timed, type Library } from './study/library.ts';
import { BUDGET, Pace } from './study/pace.ts';
import { guessPreflop, readPreflop, type Start } from './study/preflop.ts';
import { top, Uncovered, type Ranges, type Stage, type Street, type Tools } from './study/stage.ts';
import { Stages } from './study/stages.ts';
import { solveThree } from './study/three.ts';

export { withRealBets } from './study/duel.ts';
export type { Library, TableIndex } from './study/library.ts';

export interface Reply {
  replay: Replay;
  /** `null` : plus personne n'a de décision à prendre. */
  answer: Answer | null;
  /** Temps de calcul, puis temps passé à attendre des tables, en millisecondes. */
  milliseconds: number;
  loading: number;
}

/** Part du temps laissée aux rues précédentes quand elles restent à résoudre. */
const EARLIER = 0.4;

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

/** Répond à une décision : table préflop, flop résolu d'avance, calcul en direct ou règles, selon le coup. */
export class Study {
  private readonly tools: Tools;
  private readonly library: Library;
  private readonly pace: Pace;
  private readonly stages = new Stages();

  constructor(
    team: Calculator[],
    library: Library,
    now: () => number,
    options: { breathe?: () => Promise<void> | void; speed?: number } = {},
  ) {
    this.tools = { team, now, breathe: options.breathe ?? (() => undefined) };
    this.library = library;
    this.pace = new Pace(this.tools, options.speed ?? null);
  }

  async replay(s: Situation): Promise<Replay> {
    const input = encodeReplay(s.setup, s.prizes, s.board, s.acts);
    const { output } = await this.tools.team[0].call('replay_table', [], input);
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
    options: { budget?: number; onReplay?: (r: Replay) => void } & AskOptions = {},
  ): Promise<Reply> {
    const { now } = this.tools;
    const { budget = BUDGET } = options;
    const started = now();
    const { read, clock } = timed(this.library, now);
    const replay = await this.replay(s);
    options.onReplay?.(replay);
    const done = (answer: Answer | null): Reply => ({
      replay,
      answer,
      loading: clock.waited,
      milliseconds: now() - started - clock.waited,
    });
    const { states } = replay;
    const state = states[states.length - 1];
    if (state.phase !== 'mises') return done(null);
    const start = await readPreflop(read, s, states);
    if (start.answer) return done(start.answer);
    try {
      await guessPreflop(this.tools, s, states, start);
      if (state.street > 0)
        return done(
          await this.afterFlop(
            s,
            states,
            start,
            read,
            options,
            () => started + clock.waited + budget,
          ),
        );
      const answer = await ruled(this.tools, s, state, start.ranges, null, started + budget);
      return done({ ...answer, distance: measured(start.gaps) });
    } catch (e) {
      if (!(e instanceof Uncovered)) throw e;
      return done(uncovered(state));
    }
  }

  /** Suit le coup rue par rue, puis répond sur la dernière. `end` : heure limite, attente des tables comprise. */
  private async afterFlop(
    s: Situation,
    states: TableState[],
    { ranges: preflop, gaps, id }: Start,
    library: Library,
    { ahead = [], seen }: AskOptions,
    end: () => number,
  ): Promise<Answer> {
    const { now } = this.tools;
    const state = states[states.length - 1];
    let ranges = preflop;
    for (let street = 1; ; street++) {
      const from = states.findIndex((x) => x.street === street);
      const until = states.findIndex((x) => x.street > street);
      const acts = s.acts.slice(from, until < 0 ? undefined : until);
      const last = street === state.street;
      const left = end() - now();
      const deadline = now() + (last ? left : (left * EARLIER) / (state.street - street));
      const board = s.board.slice(0, street + 2);
      ranges = new Map(
        alive(states[from]).map((i) => [i, without(ranges.get(i)!, board)] as const),
      );
      // Les rues passées restent celles que le bot a jouées : seule la rue notée reçoit la main à chiffrer.
      const shown = last && seen !== undefined && show(ranges, seen);
      const stage = await this.stage(
        {
          s,
          states,
          from,
          start: states[from],
          acts: last ? [...acts, ...ahead] : acts,
          board,
          ranges,
          deadline,
        },
        `${id}${shown ? ` ${seen.combo}` : ''}`,
        library,
        last && seen !== undefined,
        last ? state : null,
      );
      if (last) {
        const answer = stage.answer(acts, state);
        if (!answer) throw new Error('Cette ligne n’existe pas dans l’arbre calculé.');
        const range = keepSome(ranges.get(answer.seat)!, answer.range, gaps);
        addGaps(gaps, answer.distance?.gaps ?? []);
        return { ...answer, range, distance: measured(gaps) };
      }
      const before = ranges;
      ranges = new Map(
        [...stage.after(acts)!].map(([i, r]) => [i, keepSome(before.get(i)!, r, gaps)] as const),
      );
      addGaps(gaps, stage.gaps(acts));
    }
  }

  /** Rue déjà calculée qui contient ces actions, ou nouveau calcul. */
  private stage(
    x: Street,
    table: string,
    library: Library,
    valued: boolean,
    /** Décision à lire au bout de ces actions. `null` : la rue est finie, seules ses ranges servent. */
    wanted: TableState | null,
  ): Promise<Stage> {
    const { s, acts, ranges } = x;
    const key = [table, s.format, s.setup, s.prizes, x.board, s.acts.slice(0, x.from), s.ranges];
    // Une table peut suivre la ligne jusqu'à une décision qu'elle n'a pas.
    const holds = (y: Stage) => (wanted ? y.answer(acts, wanted) : y.after(acts)) !== null;
    return this.stages.get(
      JSON.stringify(key),
      (y) => (y.valued || !valued) && holds(y),
      async () => {
        if ([...ranges.values()].some((r) => !(top(r) > 0))) throw new Uncovered();
        if (ranges.size > 3) return byEquity(this.tools, x);
        if (ranges.size === 3) return solveThree(this.tools, x);
        const pair = pairOf(x);
        const ready = x.board.length === 3 && !valued ? await readFlop(library, x, pair) : null;
        return ready && holds(ready) ? ready : solveDuel(this.tools, this.pace, x, pair);
      },
    );
  }
}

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
