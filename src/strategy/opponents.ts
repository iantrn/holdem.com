import type { Card } from '../domain/cards.ts';
import { evaluate } from '../domain/evaluator.ts';
import {
  positionOf,
  type HandState,
  type Hole,
  type LogEntry,
  type Street,
} from '../domain/hand.ts';
import { chartRanges } from './charts.ts';
import { computeEquity, type EquityRequest, type EquityResult } from './equity.ts';
import { preflopNode } from './preflop.ts';
import { pushFoldAt } from './pushfold.ts';
import {
  cellCombos,
  cellOfCards,
  emptyRange,
  expandRange,
  fullRange,
  parseRange,
  rangeShare,
  singleCombo,
  type Combos,
  type Range,
} from './ranges.ts';
import { describeHand, madeRank, type HandStrength } from './strength.ts';

/**
 * Range adverse estimée à partir des seules actions publiques. C'est une heuristique : les chartes du
 * projet avant le flop, puis des poids par famille de mains après. Les cartes réelles de l'adversaire
 * ne sont jamais lues.
 */
export interface OpponentRange {
  seat: number;
  combos: Combos;
  /** Poids moyen par case de la grille, pour l'affichage. */
  grid: number[];
  /** Aucune main plausible ne restait : toutes les mains possibles sont supposées. */
  widened: boolean;
  /** Raisonnement, une phrase par rue. */
  steps: { street: Street; text: string }[];
}

const LIMP = parseRange(
  '22-99, A2s-A9s, K5s-KTs, Q8s+, J8s+, T8s+, 97s+, 86s+, 75s+, 65s, 54s, A2o-ATo, K9o-KJo, QTo+, JTo',
);
/** Relance après une simple entrée, que les chartes ne couvrent pas. */
const LIMP_RERAISE = parseRange('TT+, AQs+, AKo');
const FLAT = parseRange('22-JJ, A2s-AQs, KTs+, QTs+, JTs, T9s, 98s, 87s, AJo-AQo, KQo');

/**
 * Familles de mains. `monstre` : parmi les 6 % de mains les plus fortes possibles sur ce tableau.
 * `rate` : à la rivière, tirage couleur ou quinte qui ne s'est pas complété.
 */
export type Bucket = 'monstre' | 'fort' | 'bon' | 'moyen' | 'faible' | 'tirage' | 'rate' | 'rien';
const MONSTER_SHARE = 0.06;

const isStrongDraw = (h: HandStrength): boolean =>
  h.draws.includes('tirage-couleur') || h.draws.includes('tirage-quinte');

/** Valeur à partir de laquelle une main compte parmi les plus fortes sur ce tableau. */
function monsterValue(board: readonly Card[]): number {
  const seen = new Set(board);
  const values: number[] = [];
  for (let a = 0; a < 52; a++) {
    if (seen.has(a)) continue;
    for (let b = a + 1; b < 52; b++) if (!seen.has(b)) values.push(evaluate([a, b, ...board]));
  }
  values.sort((x, y) => y - x);
  return values[Math.floor(MONSTER_SHARE * values.length)];
}

const recent = new Map<string, (hole: Hole) => Bucket>();
const REMEMBERED_BOARDS = 8;

/** Classe des mains sur un tableau donné. Les derniers tableaux sont gardés : une décision y revient plusieurs fois. */
export function classifier(board: readonly Card[]): (hole: Hole) => Bucket {
  const key = board.join();
  let classify = recent.get(key);
  if (!classify) {
    const compute = makeClassifier(board);
    const known = new Map<number, Bucket>();
    classify = (hole) => {
      const id = hole[0] < hole[1] ? hole[0] * 52 + hole[1] : hole[1] * 52 + hole[0];
      let bucket = known.get(id);
      if (!bucket) known.set(id, (bucket = compute(hole)));
      return bucket;
    };
    recent.set(key, classify);
    if (recent.size > REMEMBERED_BOARDS) recent.delete(recent.keys().next().value!);
  }
  return classify;
}

function makeClassifier(board: readonly Card[]): (hole: Hole) => Bucket {
  const top = monsterValue(board);
  return (hole) => {
    const hand = describeHand(hole, board);
    const rank = madeRank(hand.made);
    if (rank >= madeRank('deux-paires'))
      return evaluate([...hole, ...board]) >= top ? 'monstre' : 'fort';
    if (rank >= madeRank('top-paire')) return 'bon';
    if (rank >= madeRank('sous-paire')) return 'moyen';
    if (isStrongDraw(hand)) return 'tirage';
    if (board.length === 5 && isStrongDraw(describeHand(hole, board.slice(0, 4)))) return 'rate';
    return rank >= madeRank('as-haut') ? 'faible' : 'rien';
  };
}

type Move =
  'check' | 'call' | 'gros-call' | 'bet' | 'grosse-mise' | 'surmise' | 'raise' | 'raise-riviere';
const weights = (
  monstre: number,
  fort: number,
  bon: number,
  moyen: number,
  faible: number,
  tirage: number,
  rate: number,
  rien: number,
): Record<Bucket, number> => ({ monstre, fort, bon, moyen, faible, tirage, rate, rien });
/** Fréquence supposée de chaque action selon la famille de mains. Valeurs choisies pour ce projet. */
const WEIGHTS: Record<Move, Record<Bucket, number>> = {
  check: weights(0.35, 0.4, 0.5, 1, 1, 0.6, 0.7, 1),
  call: weights(0.5, 0.8, 1, 0.85, 0.35, 0.9, 0.05, 0.05),
  'gros-call': weights(0.7, 1, 0.8, 0.4, 0.08, 0.7, 0.02, 0.02),
  bet: weights(1, 1, 0.85, 0.35, 0.2, 0.65, 0.5, 0.3),
  'grosse-mise': weights(1, 0.95, 0.6, 0.12, 0.1, 0.55, 0.45, 0.2),
  surmise: weights(1, 0.6, 0.2, 0.04, 0.08, 0.5, 0.6, 0.25),
  raise: weights(1, 0.35, 0.1, 0.03, 0.03, 0.4, 0.15, 0.04),
  'raise-riviere': weights(1, 0.15, 0.03, 0.01, 0.01, 0, 0.12, 0.03),
};
const ACTION_TEXT: Record<Move, string> = {
  check: 'parole, donc un peu moins de mains fortes',
  call: 'suit, donc surtout des paires et des tirages',
  'gros-call': 'suit une grosse mise, donc peu de paires faibles',
  bet: 'mise, donc plus de mains fortes et quelques bluffs',
  'grosse-mise': 'mise gros, donc surtout des mains fortes, des tirages et quelques bluffs',
  surmise: 'mise plus que le pot, donc des mains très fortes ou des bluffs',
  raise: 'relance, donc surtout deux paires ou mieux et de gros tirages',
  'raise-riviere': 'relance à la rivière, donc presque uniquement des mains très fortes',
};

function kindOf(e: LogEntry): Move {
  if (e.type === 'check') return 'check';
  if (e.type === 'raise') return e.street === 'river' ? 'raise-riviere' : 'raise';
  if (e.type === 'call') return e.toCall >= 0.7 * (e.potBefore - e.toCall) ? 'gros-call' : 'call';
  if (e.added >= 1.1 * e.potBefore) return 'surmise';
  return e.added >= 0.75 * e.potBefore ? 'grosse-mise' : 'bet';
}

const NAMES: Record<string, string> = {
  call: 'suit',
  raise: 'relance',
  bet: 'relance',
  check: 'parole',
};

function preflopRange(state: HandState, seat: number): { range: Range; text: string } {
  const { config } = state;
  const seats = config.stacks.length;
  let range: Range = fullRange();
  const texts: string[] = [];
  state.log.forEach((e, i) => {
    if (e.seat !== seat || e.street !== 'preflop' || e.type === 'fold') return;
    const node = preflopNode(config, state.log.slice(0, i), seat);
    const chart = node.chart && chartRanges(node.chart);
    const stack = Math.min(
      config.stacks[seat],
      Math.max(...config.stacks.filter((_, k) => k !== seat)),
    );
    // Le jeu résolu ne connaît que deux coups : tapis d'entrée au bouton, puis réponse de la grosse blinde.
    const first = state.log[0];
    const inGame =
      seats === 2 &&
      first.allIn &&
      first.type === 'raise' &&
      (i === 0 || (i === 1 && e.type === 'call'));
    const solved = inGame ? pushFoldAt(stack / config.bigBlind) : null;
    let step: Range;
    let source = node.chart ? `charte « ${node.chart.title} »` : '';
    if (solved) {
      step = e.type === 'call' ? solved.call : solved.push;
      source = `équilibre tapis ou fold à ${solved.stack} bb`;
    } else if (e.type === 'check') {
      step = fullRange().map((w, c) => w - (chart ? 0.9 * chart.raise[c] : 0));
      source = 'aucune relance : tout sauf l’essentiel des mains qui relancent';
    } else if (e.type === 'call') {
      if (node.spot === 'ouverture') {
        step = LIMP;
        source = 'entrée sans relance : mains moyennes';
      } else if (chart?.call.some((w) => w > 0)) step = chart.call;
      else {
        step = FLAT;
        source = 'la charte ne paie pas ici : range moyenne supposée';
      }
    } else if (chart) step = chart.raise;
    else {
      step = LIMP_RERAISE;
      source = 'relance après une simple entrée : mains fortes supposées';
    }
    const both = range.map((w, c) => Math.min(w, step[c]));
    range = rangeShare(both) > 0 ? both : step;
    texts.push(`${NAMES[e.type]} (${source})`);
  });
  return { range, text: texts.join(', puis ') };
}

function gridOf(combos: Combos): number[] {
  const grid = emptyRange();
  combos.weight.forEach((w, i) => (grid[cellOfCards(combos.a[i], combos.b[i])] += w));
  const top = Math.max(...grid.map((w, c) => w / cellCombos(c)), 1e-9);
  return grid.map((w, c) => Math.round((100 * w) / cellCombos(c) / top) / 100);
}

/** Range estimée de `seat` au moment `state`. `dead` : cartes vues par celui qui estime. */
export function opponentRange(
  state: HandState,
  seat: number,
  dead: readonly Card[],
): OpponentRange {
  const { runout } = state.config;
  const pre = preflopRange(state, seat);
  const share = Math.round(rangeShare(pre.range) * 100);
  const steps: OpponentRange['steps'] = [
    {
      street: 'preflop',
      text: pre.text
        ? `${pre.text}, soit environ ${share} % des mains`
        : 'n’a pas encore parlé : toutes les mains',
    },
  ];
  const board: Record<Exclude<Street, 'preflop'>, number> = { flop: 3, turn: 4, river: 5 };
  const seen = state.street === 'preflop' ? [] : runout.slice(0, board[state.street]);
  const gone = [...dead, ...seen];
  const plausible = expandRange(pre.range, gone);
  const widened = !plausible.a.length;
  const all = widened ? expandRange(fullRange(), gone) : plausible;
  const weight = Float64Array.from(all.weight);
  for (const street of ['flop', 'turn', 'river'] as const) {
    const actions = state.log.filter((e) => e.seat === seat && e.street === street);
    if (!actions.length) continue;
    const cards = runout.slice(0, board[street]);
    const classify = classifier(cards);
    const buckets = Array.from(weight, (_, i) => classify([all.a[i], all.b[i]]));
    for (const e of actions) {
      const table = WEIGHTS[kindOf(e)];
      buckets.forEach((b, i) => (weight[i] *= table[b]));
    }
    steps.push({ street, text: actions.map((e) => ACTION_TEXT[kindOf(e)]).join(', puis ') });
  }
  // Poids ramenés à 1 au maximum, mains devenues négligeables écartées.
  const top = weight.reduce((m, w) => Math.max(m, w), 0);
  const keep = Array.from(weight.keys()).filter((i) => weight[i] > 0.005 * top);
  const combos: Combos = {
    a: Uint8Array.from(keep, (i) => all.a[i]),
    b: Uint8Array.from(keep, (i) => all.b[i]),
    weight: Float64Array.from(keep, (i) => weight[i] / top),
  };
  return { seat, combos, grid: gridOf(combos), widened, steps };
}

/**
 * Équité d'une main contre des ranges estimées. Des estimations trop étroites peuvent se contredire
 * (deux adversaires qui auraient les mêmes cartes) : toutes les mains possibles les remplacent alors.
 */
export function equityVersus(
  hole: Hole,
  ranges: readonly Combos[],
  request: Omit<EquityRequest, 'players'>,
): EquityResult & { widened: boolean } {
  const hero = singleCombo(hole[0], hole[1]);
  try {
    return { ...computeEquity({ ...request, players: [hero, ...ranges] }), widened: false };
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    const any = expandRange(fullRange(), [...hole, ...request.board]);
    const players = [hero, ...ranges.map(() => any)];
    return { ...computeEquity({ ...request, method: 'sampled', players }), widened: true };
  }
}

/**
 * Adversaires à compter dans l'équité : avant le flop, un joueur qui n'a pas encore choisi d'entrer
 * se couchera le plus souvent. Il ne compte pas, sauf s'il est seul ou déjà à tapis.
 */
export function engaged(s: HandState, seat: number): number[] {
  const others = s.stacks.map((_, i) => i).filter((i) => i !== seat && !s.folded[i]);
  if (s.street !== 'preflop') return others;
  const entered = others.filter(
    (i) => s.stacks[i] === 0 || s.log.some((e) => e.seat === i && e.type !== 'fold'),
  );
  return entered.length ? entered : others;
}

/** Relance nettement plus grosse que les tailles prévues par les chartes. */
export function oversized(s: HandState): boolean {
  const raises = s.log.filter((e) => e.street === 'preflop' && e.type === 'raise');
  if (!raises.length) return false;
  const usual = raises.length === 1 ? 3 * s.config.bigBlind : 4 * raises[raises.length - 2].to;
  return raises[raises.length - 1].to > 2 * usual;
}

/** Garde les mains qui continueraient face à une mise, avec leur nouveau poids. */
export function weigh(combos: Combos, board: readonly Card[], big: boolean): Combos {
  const table = WEIGHTS[big ? 'gros-call' : 'call'];
  const classify = classifier(board);
  const weight = Array.from(
    combos.weight,
    (w, i) => w * table[classify([combos.a[i], combos.b[i]])],
  );
  const keep = weight.map((w, i) => (w > 0.01 ? i : -1)).filter((i) => i >= 0);
  return {
    a: Uint8Array.from(keep, (i) => combos.a[i]),
    b: Uint8Array.from(keep, (i) => combos.b[i]),
    weight: Float64Array.from(keep, (i) => weight[i]),
  };
}

export const seatName = (state: HandState, seat: number): string =>
  positionOf(seat, state.config.button, state.stacks.length);
