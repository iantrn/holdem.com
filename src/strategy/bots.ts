import {
  actsAfter,
  legalActions,
  potTotal,
  price,
  viewFor,
  visibleBoard,
  type Action,
  type HandState,
  type LegalActions,
} from '../domain/hand.ts';
import type { Rng } from '../domain/rng.ts';
import { chartRanges } from './charts.ts';
import { engaged, equityVersus, opponentRange, oversized } from './opponents.ts';
import { preflopNode } from './preflop.ts';
import { pushFoldAt } from './pushfold.ts';
import {
  cellCombos,
  cellInfo,
  CELLS,
  cellOfCards,
  expandRange,
  fullRange,
  rangeShare,
  type Range,
} from './ranges.ts';
import { describeHand } from './strength.ts';

/**
 * Bots à règles. Chaque profil est un jeu de réglages lisibles : aucun n'est un solveur.
 * Un bot reçoit seulement ce que sa place voit (`viewFor`).
 */
export const BOT_IDS = ['debutant', 'payeur', 'prudent', 'agressif', 'equilibre'] as const;
export type BotId = (typeof BOT_IDS)[number];

export interface BotProfile {
  id: BotId;
  name: string;
  summary: string;
  /** Comment l'exploiter, ou s'en méfier. */
  tip: string;
  /** Largeur des ranges de relance et d'appel, en multiple des chartes. */
  raiseWidth: number;
  callWidth: number;
  /** Part des mains de relance simplement suivies. */
  passive: number;
  /** Suppose que l'adversaire peut avoir n'importe quelle main, quelles que soient ses actions. */
  ignoresActions: boolean;
  /** Erreur d'appréciation sur l'équité (écart type). */
  noise: number;
  /** Équité demandée au-delà de la cote pour suivre. Négatif : paie trop. */
  callMargin: number;
  /** Équité à partir de laquelle il mise pour la valeur, contre un seul adversaire. */
  valueAt: number;
  valueFrequency: number;
  /** Fréquence de mise avec un tirage, puis sans rien. */
  semiBluff: number;
  bluff: number;
  /** Équité à partir de laquelle il relance une mise. */
  raiseAt: number;
  /** Tailles de mise, en part du pot. */
  sizes: readonly number[];
}

export const BOTS: Record<BotId, BotProfile> = {
  debutant: {
    id: 'debutant',
    name: 'Débutant',
    summary:
      'Joue trop de mains, entre souvent sans relancer et juge mal sa force. Il ne tient pas compte de vos mises.',
    tip: 'Misez vos bonnes mains, il paiera. Les bluffs sont peu utiles.',
    raiseWidth: 0.7,
    callWidth: 2.6,
    passive: 0.55,
    ignoresActions: true,
    noise: 0.13,
    callMargin: -0.02,
    valueAt: 0.72,
    valueFrequency: 0.5,
    semiBluff: 0.15,
    bluff: 0.1,
    raiseAt: 0.88,
    sizes: [0.25, 0.5, 1],
  },
  payeur: {
    id: 'payeur',
    name: 'Payeur',
    summary: 'Suit beaucoup trop, relance rarement et ne bluffe presque jamais.',
    tip: 'Misez plus souvent et plus gros pour la valeur, et bluffez rarement. S’il relance, il est très fort.',
    raiseWidth: 0.5,
    callWidth: 3,
    passive: 0.4,
    ignoresActions: false,
    noise: 0.05,
    callMargin: -0.2,
    valueAt: 0.75,
    valueFrequency: 0.45,
    semiBluff: 0.05,
    bluff: 0.01,
    raiseAt: 0.88,
    sizes: [0.33, 0.5],
  },
  prudent: {
    id: 'prudent',
    name: 'Prudent',
    summary: 'Joue peu de mains et ne met de l’argent au pot qu’avec du solide. Il abandonne vite.',
    tip: 'Prenez-lui les petits pots par des mises. S’il résiste, il a une vraie main.',
    raiseWidth: 0.6,
    callWidth: 0.55,
    passive: 0.05,
    ignoresActions: false,
    noise: 0.04,
    callMargin: 0.1,
    valueAt: 0.68,
    valueFrequency: 0.85,
    semiBluff: 0.25,
    bluff: 0.06,
    raiseAt: 0.84,
    sizes: [0.5, 0.66],
  },
  agressif: {
    id: 'agressif',
    name: 'Agressif',
    summary: 'Ouvre large, sur-relance souvent et mise même sans rien.',
    tip: 'Laissez-le bluffer et payez avec vos paires moyennes. Il abandonne souvent quand on lui résiste.',
    raiseWidth: 1.9,
    callWidth: 0.9,
    passive: 0,
    ignoresActions: false,
    noise: 0.04,
    callMargin: 0.02,
    valueAt: 0.5,
    valueFrequency: 0.95,
    semiBluff: 0.9,
    bluff: 0.7,
    raiseAt: 0.64,
    sizes: [0.66, 0.75, 1],
  },
  equilibre: {
    id: 'equilibre',
    name: 'Équilibré',
    summary:
      'Suit les chartes de l’application, compare son équité à la cote et mélange valeur et bluffs.',
    tip: 'Pas de faille grossière, mais il abandonne un peu trop face à une pression répétée.',
    raiseWidth: 1,
    callWidth: 1,
    passive: 0,
    ignoresActions: false,
    noise: 0.015,
    callMargin: -0.02,
    valueAt: 0.56,
    valueFrequency: 0.9,
    semiBluff: 0.55,
    bluff: 0.3,
    raiseAt: 0.74,
    sizes: [0.5, 0.66, 0.75],
  },
};

/* Classement des mains de départ : formule de Chen, un repère simple et public. */
const CHEN = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 10];
function chen(cell: number): number {
  const { high, low, suited } = cellInfo(cell);
  if (high === low) return Math.max(5, CHEN[high] * 2);
  const gap = high - low - 1;
  let score = CHEN[high] + (suited ? 2 : 0) - [0, 1, 2, 4, 5][Math.min(gap, 4)];
  if (gap < 2 && high < 10) score += 1;
  return score;
}
const ORDER = Array.from({ length: CELLS }, (_, i) => i).sort((a, b) => {
  const x = cellInfo(a);
  const y = cellInfo(b);
  return chen(b) - chen(a) || y.high + y.low - x.high - x.low || a - b;
});

/** Élargit ou resserre une range jusqu'à la part voulue, par ordre de force. */
export function resize(range: Range, factor: number, exclude?: Range): number[] {
  const target = Math.min(1, rangeShare(range) * factor) * 1326;
  const next = [...range];
  let combos = rangeShare(range) * 1326;
  const allowed = (c: number) => !exclude || exclude[c] === 0;
  if (factor > 1)
    for (const c of ORDER) {
      if (combos >= target) break;
      if (next[c] >= 1 || !allowed(c)) continue;
      combos += (1 - next[c]) * cellCombos(c);
      next[c] = 1;
    }
  else
    for (const c of [...ORDER].reverse()) {
      if (combos <= target) break;
      combos -= next[c] * cellCombos(c);
      next[c] = 0;
    }
  return next;
}

const resized = new Map<string, { raise: number[]; call: number[] }>();
function botRanges(profile: BotProfile, chart: Parameters<typeof chartRanges>[0]) {
  const key = `${profile.id} ${chart.id}`;
  let r = resized.get(key);
  if (!r) {
    const base = chartRanges(chart);
    const raise = resize(base.raise, profile.raiseWidth);
    // Les mains de relance abandonnées par un profil passif rejoignent ses appels.
    const kept = base.call.map((w, c) => Math.max(raise[c] ? 0 : w, raise[c] ? 0 : base.raise[c]));
    const call = rangeShare(base.call)
      ? resize(kept, profile.callWidth, raise)
      : profile.callWidth > 1
        ? resize(raise, profile.callWidth, raise).map((w, c) => (raise[c] ? 0 : w))
        : raise.map(() => 0);
    resized.set(key, (r = { raise, call }));
  }
  return r;
}

const SAMPLES = 1200;

/** Bruit gaussien approché par une somme de tirages uniformes. */
const gauss = (rng: Rng): number => {
  let s = 0;
  for (let i = 0; i < 6; i++) s += rng.next();
  return (s - 3) / Math.SQRT1_2;
};

function estimate(s: HandState, seat: number, profile: BotProfile, rng: Rng): number {
  const hole = s.config.holes[seat]!;
  const board = visibleBoard(s);
  const dead = [...hole, ...board];
  const ranges = engaged(s, seat).map((i) =>
    profile.ignoresActions ? expandRange(fullRange(), dead) : opponentRange(s, i, hole).combos,
  );
  const { equity } = equityVersus(hole, ranges, {
    board,
    samples: SAMPLES,
    seed: String(rng.int(1_000_000_000)),
    method: board.length === 5 && ranges.length === 1 ? 'exact' : 'sampled',
  });
  return equity[0] + profile.noise * gauss(rng);
}

/** Total misé, arrondi au quart de bb et borné par les règles. Presque tout le tapis : tout le tapis. */
function toSize(s: HandState, legal: LegalActions, to: number): Action {
  const range = (legal.bet ?? legal.raise)!;
  const step = s.config.bigBlind / 4;
  const rounded = Math.round(to / step) * step;
  const amount = rounded >= 0.6 * range.max ? range.max : Math.max(range.min, rounded);
  return { type: legal.bet ? 'bet' : 'raise', to: Math.min(range.max, amount) };
}

const passive = (legal: LegalActions): Action => ({ type: legal.canCheck ? 'check' : 'fold' });

/** Décision du bot assis à la place qui doit parler. */
export function decide(full: HandState, profile: BotProfile, rng: Rng): Action {
  const legal = legalActions(full);
  if (!legal) throw new Error('Aucune décision à prendre');
  const s = viewFor(full, legal.seat);
  if (!s.config.holes[legal.seat]) throw new Error('Le bot ne connaît pas ses cartes');
  return s.street === 'preflop'
    ? preflop(s, legal, profile, rng)
    : postflop(s, legal, profile, rng);
}

function preflop(s: HandState, legal: LegalActions, profile: BotProfile, rng: Rng): Action {
  const { seat } = legal;
  const { bigBlind, button, stacks } = s.config;
  const hole = s.config.holes[seat]!;
  const cell = cellOfCards(hole[0], hole[1]);
  const seats = stacks.length;
  const node = preflopNode(s.config, s.log, seat);
  const others = stacks.map((_, i) => i).filter((i) => i !== seat && !s.folded[i]);
  const depth = Math.min(stacks[seat], Math.max(...others.map((i) => stacks[i]))) / bigBlind;

  // Tapis courts en tête-à-tête : équilibre tapis ou fold, élargi ou resserré selon le profil.
  const solved = seats === 2 && depth <= 12 ? pushFoldAt(depth) : null;
  if (solved && node.raiser < 0 && !s.log.length && legal.raise) {
    const push = resize(solved.push, Math.min(1.4, profile.raiseWidth));
    if (rng.next() < push[cell]) return { type: 'raise', to: legal.raise.max };
    return rng.next() < profile.passive ? { type: 'call' } : { type: 'fold' };
  }

  // Prix inhabituel ou situation sans charte : on compare équité et cote.
  if (
    legal.callAmount &&
    (legal.callAmount > 0.25 * stacks[seat] ||
      legal.callIsAllIn ||
      oversized(s) ||
      (!node.chart && node.raiser >= 0))
  ) {
    const need = price(s, seat, legal.callAmount).equity;
    const eq = estimate(s, seat, profile, rng);
    if (eq < need + profile.callMargin) return passive(legal);
    return eq > 0.56 && legal.raise ? { type: 'raise', to: legal.raise.max } : { type: 'call' };
  }

  if (!node.chart) {
    // Option de la grosse blinde après des entrées sans relance.
    const strong = resize(fullRange(), 0.14 * profile.raiseWidth);
    return legal.raise && rng.next() < strong[cell] && rng.next() >= profile.passive
      ? toSize(s, legal, (3.5 + node.limpers) * bigBlind)
      : legal.canCheck
        ? { type: 'check' }
        : { type: 'fold' };
  }
  const { raise, call } = botRanges(profile, node.chart);
  if (legal.raise && rng.next() < raise[cell]) {
    if (rng.next() < profile.passive) return { type: legal.canCheck ? 'check' : 'call' };
    if (node.raiser < 0)
      return toSize(
        s,
        legal,
        (node.position === 'SB' ? 3 : 2.5) * bigBlind + node.limpers * bigBlind,
      );
    const after = actsAfter(seat, node.raiser, button, seats);
    const factor = node.spot === 'face-ouverture' ? (after ? 3 : 4) : 2.3;
    return toSize(s, legal, s.currentBet * (factor + node.callers));
  }
  if (legal.callAmount && (rng.next() < call[cell] || (raise[cell] > 0 && !legal.raise)))
    return { type: 'call' };
  return passive(legal);
}

function postflop(s: HandState, legal: LegalActions, profile: BotProfile, rng: Rng): Action {
  const { seat } = legal;
  const { button, stacks } = s.config;
  const hole = s.config.holes[seat]!;
  const board = visibleBoard(s);
  const others = stacks.map((_, i) => i).filter((i) => i !== seat && !s.folded[i]);
  const eq = estimate(s, seat, profile, rng);
  const pot = potTotal(s);
  const draws = describeHand(hole, board).draws;
  const drawing =
    board.length < 5 && draws.some((d) => d === 'tirage-couleur' || d === 'tirage-quinte');
  const last = others.every((i) => actsAfter(seat, i, button, stacks.length));
  const lead = s.log.findLast(
    (e) => e.street !== s.street && (e.type === 'bet' || e.type === 'raise'),
  );
  // À plusieurs, les seuils de valeur baissent en équité brute mais les bluffs perdent leur intérêt.
  const crowd = others.length;
  const fair = (x: number) => x ** (1 + 0.45 * (crowd - 1));
  const size = profile.sizes[rng.int(profile.sizes.length)];

  if (!legal.callAmount) {
    const range = legal.bet ?? legal.raise;
    if (!range) return { type: 'check' };
    const bet = () => toSize(s, legal, s.currentBet + size * pot);
    if (eq >= fair(profile.valueAt))
      return rng.next() < profile.valueFrequency ? bet() : passive(legal);
    // Sans l'initiative ni la dernière parole, un bluff réussit moins souvent.
    const chance =
      (drawing ? profile.semiBluff : profile.bluff) *
      (lead?.seat === seat ? 1 : last ? 0.7 : 0.25) *
      0.5 ** (crowd - 1);
    return rng.next() < chance ? bet() : passive(legal);
  }

  const need = price(s, seat, legal.callAmount).equity;
  if (legal.raise) {
    const raiseTo = () => toSize(s, legal, s.currentBet + size * (pot + legal.callAmount));
    if (eq >= fair(profile.raiseAt) && rng.next() < profile.valueFrequency) return raiseTo();
    if (
      drawing &&
      crowd === 1 &&
      !s.log.some((e) => e.street === s.street && e.type === 'raise') &&
      rng.next() < 0.3 * profile.semiBluff
    )
      return raiseTo();
  }
  // Un tirage peut encore gagner plus que le pot actuel.
  const future = drawing && s.stacks[seat] > 2 * legal.callAmount ? 0.05 : 0;
  return eq + future >= need + profile.callMargin ? { type: 'call' } : { type: 'fold' };
}
