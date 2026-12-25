import type { Card } from '../domain/cards.ts';
import type { Concept, Verdict } from '../domain/scenario.ts';
import {
  blindSeats,
  STREETS,
  type ActionType,
  type HandState,
  type LogEntry,
} from '../domain/hand.ts';
import { evaluate } from '../domain/evaluator.ts';
import { seatName } from './table.ts';

/**
 * Puzzles générés par le module `puzzle.wasm` : lecture de son texte, et table à chaque pas du coup.
 * Rien n'est recalculé ici, sauf la position des jetons.
 */

export type Side = 'preflop' | 'postflop';
export const SIDES: readonly Side[] = ['preflop', 'postflop'];

/** Scénarios, dans l'ordre du module : le rang entre dans la graine d'un puzzle. */
export const SCENES = [
  { id: 'ouverture', side: 'preflop', concept: 'ouverture' },
  { id: 'defense-blinde', side: 'preflop', concept: 'defense-blindes' },
  { id: 'sur-relance', side: 'preflop', concept: 'sur-relance' },
  { id: 'squeeze', side: 'preflop', concept: 'sur-relance' },
  { id: 'face-3-bet', side: 'preflop', concept: 'sur-relance' },
  { id: 'face-4-bet', side: 'preflop', concept: 'sur-relance' },
  { id: 'push-fold', side: 'preflop', concept: 'tapis-court' },
  { id: 'icm', side: 'preflop', concept: 'tapis-court' },
  { id: 'cbet', side: 'postflop', concept: 'mise-de-continuation' },
  { id: 'defense-cbet', side: 'postflop', concept: 'cote-du-pot' },
  { id: 'check-raise', side: 'postflop', concept: 'texture' },
  { id: 'face-check-raise', side: 'postflop', concept: 'cote-du-pot' },
  { id: 'barrel', side: 'postflop', concept: 'mise-de-continuation' },
  { id: 'defense-barrel', side: 'postflop', concept: 'cote-du-pot' },
  { id: 'semi-bluff', side: 'postflop', concept: 'tirages' },
  { id: 'probe', side: 'postflop', concept: 'position' },
  { id: 'value', side: 'postflop', concept: 'valeur' },
  { id: 'bluff', side: 'postflop', concept: 'bluff' },
  { id: 'bluff-catch', side: 'postflop', concept: 'bluff-catch' },
  { id: 'taille', side: 'postflop', concept: 'taille-de-mise' },
  { id: 'trois', side: 'postflop', concept: 'valeur' },
] as const satisfies readonly { id: string; side: Side; concept: Concept }[];
export type SceneId = (typeof SCENES)[number]['id'];
/**
 * Trois joueurs après le flop : aucun équilibre n'y est garanti. Ce scénario ne se joue que choisi par le
 * joueur, sans cote ni statistique.
 */
export const isRanked = (id: SceneId): boolean => id !== 'trois';
export const RANKED = SCENES.filter((s) => isRanked(s.id));
export const sceneRank = (id: SceneId): number => SCENES.findIndex((s) => s.id === id);

/** Lignes préflop des tables de flops, dans l'ordre du module. */
export const FLOP_LINES = [
  'bouton-100',
  'bouton-relance-100',
  'cutoff-relance-100',
  'milieu-100',
  'bouton-30',
] as const;

/** Tables d'après le flop, dans l'ordre du module. */
export const AFTER_TABLES = [...FLOP_LINES.map((l) => `${l}.flops`), 'trois.bin'];

/** Ce qui désigne un puzzle : le même partout pour une même version. */
export interface PuzzleRef {
  scene: SceneId;
  seed: number;
}

export interface PuzzleMove {
  type: ActionType;
  /** Total engagé sur la rue. */
  to: number;
  allIn: boolean;
}
export interface PuzzleOption extends PuzzleMove {
  /** Part du temps où la solution joue ainsi, de 0 à 1. */
  play: number;
  /** Gain moyen en centièmes de grosse blinde. Avant le flop et face à une mise, se coucher vaut zéro. */
  gain: number;
  /** Perte par rapport à la meilleure action, en part de `scale`. */
  loss: number;
  /** Absent : ce calcul ne sait pas noter l'action. Elle n'est pas proposée, seule la correction la montre. */
  verdict?: Verdict;
  /** Action jouée si la main continue : celle-ci, ou la solution après une erreur. */
  next: number;
}
export interface Rival {
  seat: number;
  /** Poids de chaque case, le plus grand à 1. */
  range: number[];
  /** Combinaisons possibles, une fois retirées les cartes du joueur. */
  combos: number;
}
export interface PuzzleAsk {
  pot: number;
  call: number;
  /** Base des seuils : le pot, ou cinq blindes avant le flop si le pot est plus petit. */
  scale: number;
  best: number;
  options: PuzzleOption[];
  /** Écart entre la meilleure et la pire action, en part de `scale`. */
  spread: number;
  rivals: Rival[];
  /** Part du pot qui dépasse le tapis du joueur : elle reviendra à celui qui l'a misée. */
  spare: number;
  /** Équité pour suivre sans perdre, commission comprise. Absente si suivre n'est pas proposé. */
  need?: number;
  /** Équité exacte contre la range adverse. Après le flop seulement. */
  equity?: number;
  /** Part à défendre pour qu'un bluff de cette taille ne rapporte rien. */
  defend?: number;
  /** Part de sa range que le joueur garde ici dans la solution. Avant le flop seulement. */
  keeps?: number;
  /** Part des mains adverses devant, puis derrière, que retirent les cartes du joueur. */
  blocks?: [number, number];
  /** Écart à l'équilibre du calcul, en part du pot. */
  gap?: number;
  /** Itérations du calcul en direct. 0 : lu dans une table. */
  rounds?: number;
}

export interface PuzzleStep {
  side: Side;
  scene: SceneId;
  seed: number;
  /** Table d'où vient la situation, par exemple « cash-100 ». */
  table: string;
  /** Commission prise sur le pot, et son plafond. Absente si la table n'en prend pas. */
  rake?: { rate: number; cap: number };
  hero: number;
  names: string[];
  hole: [Card, Card];
  /** Main adverse et sa place, après le flop. À ne montrer qu'à la fin. */
  rival?: { seat: number; hole: [Card, Card] };
  /** Table avant la première action, puis après chacune. */
  states: HandState[];
  ask?: PuzzleAsk;
  /** Fin du coup. `suite` : rien de plus n'est posé. */
  end?: { type: 'couche' | 'abattage' | 'suite'; winners: number[] };
}

type Pair = [number, number];
interface Raw {
  kind: Side;
  scene: SceneId;
  seed: number;
  table: string;
  players: number;
  button: number;
  stack: number;
  ante: number;
  rake: Pair;
  line: Pair[];
  hole: Pair;
  /** Avant le flop. */
  absent?: number;
  /** Place du joueur : avant le flop, ou à trois joueurs après. */
  seat?: number;
  /** Après le flop : 0 parle le premier. */
  hero?: 0 | 1;
  rival?: Pair;
  board?: Card[];
  log?: [number, number, number][];
  end?: { type: 'fold' | 'showdown' | 'stop' };
  ask?: {
    pot: number;
    call: number;
    scale?: number;
    spare?: number;
    best: number;
    options: Record<'kind' | 'to' | 'play' | 'gain' | 'loss' | 'grade' | 'next', number>[];
    spread: number;
    gap?: number;
    rounds?: number;
    equity?: number;
    need?: number;
    defend?: number;
    keeps?: number;
    blocks?: Pair;
    range?: number[];
    combos?: number;
    rivals?: { seat: number; range: number[]; combos: number }[];
  };
}

/** Par note du module. Au-delà : action non notée. */
const VERDICTS: readonly (Verdict | undefined)[] = ['best', 'ok', 'mistake'];
const ENDS = { fold: 'couche', showdown: 'abattage', stop: 'suite' } as const;

/** Blindes d'une table de puzzle, en centièmes de grosse blinde. */
const SMALL = 50;
const BIG = 100;

/** Avance d'une action. Le module a déjà contrôlé la main : ici, on déplace les jetons. */
function advance(s: HandState, kind: number, to: number): HandState {
  const seat = s.toAct;
  const total = kind === 3 ? to : kind === 2 ? s.currentBet : s.streetBets[seat];
  const added = Math.min(s.stacks[seat], total - s.streetBets[seat]);
  const type: ActionType =
    kind === 0
      ? 'fold'
      : kind === 1
        ? 'check'
        : kind === 2
          ? 'call'
          : s.currentBet > 0
            ? 'raise'
            : 'bet';
  const move = (list: readonly number[], by: number) =>
    list.map((x, i) => (i === seat ? x + by : x));
  const bet = s.streetBets[seat] + added;
  const entry: LogEntry = {
    street: s.street,
    seat,
    type,
    to: bet,
    added,
    allIn: added > 0 && added === s.stacks[seat],
    potBefore: s.contributed.reduce((a, b) => a + b, 0),
    toCall: Math.max(0, Math.min(s.stacks[seat], s.currentBet - s.streetBets[seat])),
  };
  const next: HandState = {
    ...s,
    stacks: move(s.stacks, -added),
    streetBets: move(s.streetBets, added),
    contributed: move(s.contributed, added),
    folded: s.folded.map((f, i) => f || (i === seat && kind === 0)),
    currentBet: Math.max(s.currentBet, bet),
    actedAt: s.actedAt.map((a, i) => (i === seat ? Math.max(s.currentBet, bet) : a)),
    log: [...s.log, entry],
  };
  return { ...next, toAct: following(next, seat) };
}

/** Première place qui doit encore parler après `from`, -1 si la rue est finie. */
function following(s: HandState, from: number): number {
  const n = s.stacks.length;
  const alive = s.folded.filter((f) => !f).length;
  if (alive < 2) return -1;
  for (let k = 1; k <= n; k++) {
    const seat = (from + k) % n;
    if (s.folded[seat] || s.stacks[seat] === 0) continue;
    const owes = s.streetBets[seat] < s.currentBet;
    const other = s.stacks.some((x, i) => i !== seat && !s.folded[i] && x > 0);
    if (owes || (s.actedAt[seat] < 0 && other)) return seat;
  }
  return -1;
}

function nextStreet(s: HandState): HandState {
  const zero = s.stacks.map(() => 0);
  const next: HandState = {
    ...s,
    street: STREETS[STREETS.indexOf(s.street) + 1],
    streetBets: zero,
    currentBet: 0,
    actedAt: zero.map(() => -1),
  };
  return { ...next, toAct: following(next, s.config.button) };
}

/** Lit le texte du module. */
export function readPuzzle(text: string): PuzzleStep {
  const raw = JSON.parse(text) as Raw;
  // Après le flop, les trois premières places se sont toujours couchées : on montre une table de six.
  const absent = raw.kind === 'postflop' ? 3 : (raw.absent ?? 0);
  const players = raw.players - absent;
  const button = raw.button - absent;
  const blinds = blindSeats(button, players);
  const names = Array.from({ length: players }, (_, i) => seatName(i, button, players));
  const bets = names.map((_, i) => (i === blinds.small ? SMALL : i === blinds.big ? BIG : 0));
  const board = raw.board ?? [];
  let state: HandState = {
    config: {
      button,
      smallBlind: SMALL,
      bigBlind: BIG,
      stacks: names.map(() => raw.stack),
      holes: names.map(() => null),
      runout: board,
    },
    street: 'preflop',
    status: 'betting',
    toAct: 0,
    stacks: names.map((_, i) => raw.stack - bets[i] - (i === blinds.big ? raw.ante : 0)),
    streetBets: bets,
    contributed: names.map((_, i) => bets[i] + (i === blinds.big ? raw.ante : 0)),
    folded: names.map(() => false),
    currentBet: BIG,
    lastRaise: BIG,
    actedAt: names.map(() => -1),
    log: [],
    result: null,
  };
  state = { ...state, toAct: following(state, blinds.big) };
  const states = [state];
  const play = (kind: number, to: number) => {
    state = advance(state, kind, to);
    states.push(state);
  };
  for (const [kind, to] of raw.line.slice(absent)) play(kind, to);

  let hero = (raw.seat ?? 0) - absent;
  let rivalSeat = -1;
  if (raw.kind === 'postflop') {
    const deal = (street: number) => {
      while (STREETS.indexOf(state.street) < street && state.toAct < 0) {
        state = nextStreet(state);
        states.push(state);
      }
    };
    deal(1);
    if (raw.hero !== undefined) {
      const order = [state.toAct, following(state, state.toAct)];
      hero = order[raw.hero];
      rivalSeat = order[1 - raw.hero];
    }
    for (const [street, kind, to] of raw.log ?? []) {
      deal(street + 1);
      play(kind, to);
    }
    if (raw.ask || raw.end?.type === 'showdown') deal(board.length - 2);
  }

  const holes = names.map((_, i) => (i === hero ? raw.hole : i === rivalSeat ? raw.rival! : null));
  const ended = raw.end !== undefined;
  const fixed = states.map((s, i) => ({
    ...s,
    config: { ...s.config, holes },
    status: ended && i === states.length - 1 ? ('complete' as const) : s.status,
  }));
  const last = fixed.at(-1)!;
  const step: PuzzleStep = {
    side: raw.kind,
    scene: raw.scene,
    seed: raw.seed,
    table: raw.table,
    hero,
    names,
    hole: raw.hole,
    states: fixed,
  };
  if (raw.rake[0] > 0) step.rake = { rate: raw.rake[0] / 1000, cap: raw.rake[1] };
  if (raw.rival) step.rival = { seat: rivalSeat, hole: raw.rival };
  if (raw.end) {
    const type = ENDS[raw.end.type];
    step.end = { type, winners: type === 'suite' ? [] : winnersOf(last, board) };
  }
  if (raw.ask) step.ask = readAsk(raw.ask, last, absent, rivalSeat);
  return step;
}

function winnersOf(s: HandState, board: readonly Card[]): number[] {
  const alive = s.folded.flatMap((f, i) => (f ? [] : [i]));
  if (alive.length < 2) return alive;
  const forces = alive.map((i) => evaluate([...board, ...s.config.holes[i]!]));
  const top = Math.max(...forces);
  return alive.filter((_, k) => forces[k] === top);
}

function readAsk(
  ask: NonNullable<Raw['ask']>,
  s: HandState,
  absent: number,
  rivalSeat: number,
): PuzzleAsk {
  const part = (x: number | undefined) => (x === undefined ? undefined : x / 1000);
  const percent = (range: readonly number[]) => range.map((x) => x / 100);
  const seat = s.toAct;
  const out: PuzzleAsk = {
    pot: ask.pot,
    call: ask.call,
    scale: ask.scale ?? ask.pot,
    spare: ask.spare ?? 0,
    best: ask.best,
    spread: ask.spread / 1e4,
    rivals:
      ask.rivals?.map((r) => ({
        seat: r.seat - absent,
        range: percent(r.range),
        combos: r.combos / 10,
      })) ??
      (ask.range
        ? [{ seat: rivalSeat, range: percent(ask.range), combos: (ask.combos ?? 0) / 10 }]
        : []),
    options: ask.options.map((o) => {
      const { type, to, allIn } = advance(s, o.kind, o.to).log.at(-1)!;
      // Miser ce que l'adversaire a derrière revient à le mettre à tapis.
      const covers = s.stacks.every(
        (x, i) => i === seat || s.folded[i] || x + s.streetBets[i] <= o.to,
      );
      return {
        type,
        to,
        allIn: allIn || (o.kind === 3 && covers),
        play: o.play / 1000,
        gain: o.gain / 10,
        loss: o.loss / 1e4,
        verdict: VERDICTS[o.grade],
        next: o.next,
      };
    }),
  };
  if (ask.need !== undefined) out.need = part(ask.need);
  if (ask.equity !== undefined && ask.equity >= 0) out.equity = part(ask.equity);
  if (ask.defend !== undefined) out.defend = part(ask.defend);
  if (ask.keeps !== undefined && ask.call > 0) out.keeps = part(ask.keeps);
  if (ask.blocks) out.blocks = [ask.blocks[0] / 1000, ask.blocks[1] / 1000];
  if (ask.gap !== undefined) out.gap = ask.gap / 1e5;
  if (ask.rounds !== undefined) out.rounds = ask.rounds;
  return out;
}

/** Deux puzzles qui posent la même question : même ligne, même tableau, même main. */
export const puzzleKey = (p: PuzzleStep): string => {
  const last = p.states.at(-1)!;
  const moves = last.log.map((e) => `${e.type[0]}${e.to}`).join('');
  return [p.scene, p.table, moves, last.config.runout.join('.'), p.hole.join('.')].join('|');
};
