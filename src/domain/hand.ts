import { assertDistinct, isCard, type Card } from './cards.ts';
import { evaluate } from './evaluator.ts';
import { settle, type Settlement } from './pots.ts';

export const STREETS = ['preflop', 'flop', 'turn', 'river'] as const;
export type Street = (typeof STREETS)[number];
export const BOARD_SIZE: Record<Street, number> = { preflop: 0, flop: 3, turn: 4, river: 5 };

export type Hole = readonly [Card, Card];

/** Données de départ d'une main. Montants en centièmes de grosse blinde. */
export interface HandConfig {
  button: number;
  smallBlind: number;
  bigBlind: number;
  stacks: readonly number[];
  /** null : cartes inconnues. */
  holes: readonly (Hole | null)[];
  /** Cartes communes connues, 0 à 5, dans l'ordre de sortie. */
  runout: readonly Card[];
}

/** `to` : total engagé sur la rue après l'action. */
export type Action =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  | { type: 'bet'; to: number }
  | { type: 'raise'; to: number };
export type ActionType = Action['type'];

export interface LogEntry {
  street: Street;
  seat: number;
  type: ActionType;
  /** Total engagé sur la rue après l'action. */
  to: number;
  added: number;
  allIn: boolean;
  potBefore: number;
  /** Montant à suivre avant l'action. */
  toCall: number;
}

export interface HandState {
  readonly config: HandConfig;
  readonly street: Street;
  /** awaiting-cards : la suite du tableau n'est pas connue. */
  readonly status: 'betting' | 'awaiting-cards' | 'complete';
  /** Place qui doit parler, -1 sinon. */
  readonly toAct: number;
  readonly stacks: readonly number[];
  readonly streetBets: readonly number[];
  readonly contributed: readonly number[];
  readonly folded: readonly boolean[];
  readonly currentBet: number;
  /** Taille de la dernière mise ou relance complète. */
  readonly lastRaise: number;
  /** Mise en cours quand la place a parlé pour la dernière fois sur cette rue, -1 si elle n'a pas parlé. */
  readonly actedAt: readonly number[];
  readonly log: readonly LogEntry[];
  /** null tant que la main n'est pas finie, ou si un abattage implique des cartes inconnues. */
  readonly result: Settlement | null;
}

export interface LegalActions {
  seat: number;
  canFold: boolean;
  canCheck: boolean;
  /** Montant à ajouter pour suivre, plafonné au tapis. 0 si rien à suivre. */
  callAmount: number;
  callIsAllIn: boolean;
  /** Bornes du total `to`. */
  bet: { min: number; max: number } | null;
  raise: { min: number; max: number } | null;
}

export class IllegalActionError extends Error {
  override name = 'IllegalActionError';
}

export const visibleBoard = (s: HandState): Card[] =>
  s.config.runout.slice(0, BOARD_SIZE[s.street]);
export const potTotal = (s: HandState): number => s.contributed.reduce((a, b) => a + b, 0);

/**
 * Pot que la place peut réellement disputer si elle suit : l'excédent qu'elle ne peut pas couvrir
 * sera rendu ou ira dans un pot annexe. C'est ce pot qui sert au calcul de la cote.
 */
export function price(s: HandState, seat: number, toCall: number): { pot: number; equity: number } {
  const cover = s.contributed[seat] + toCall;
  const pot = s.contributed.reduce((sum, c) => sum + Math.min(c, cover), 0);
  return { pot, equity: toCall / (pot + toCall) };
}
export const seatCount = (s: HandState): number => s.stacks.length;

export function blindSeats(button: number, seats: number): { small: number; big: number } {
  return seats === 2
    ? { small: button, big: (button + 1) % 2 }
    : { small: (button + 1) % seats, big: (button + 2) % seats };
}

/** Plafond qui garde toutes les sommes exactes. */
const MAX_AMOUNT = 1_000_000_000;

function validateConfig(c: HandConfig): void {
  const n = c.stacks.length;
  const integer = (x: number) => Number.isSafeInteger(x);
  if (n < 2 || n > 6) throw new RangeError(`Nombre de places non pris en charge : ${n}`);
  if (!integer(c.button) || c.button < 0 || c.button >= n) throw new RangeError('Bouton invalide');
  if (
    !integer(c.smallBlind) ||
    !integer(c.bigBlind) ||
    c.smallBlind < 1 ||
    c.bigBlind < c.smallBlind
  )
    throw new RangeError('Blindes invalides');
  if ([...c.stacks, c.bigBlind].some((s) => !integer(s) || s < 1 || s > MAX_AMOUNT))
    throw new RangeError('Tapis ou blinde hors limites');
  if (c.holes.length !== n) throw new RangeError('Il faut une main (ou null) par place');
  if (c.runout.length > 5) throw new RangeError('Plus de cinq cartes communes');
  const known = [...c.holes.flatMap((h) => h ?? []), ...c.runout];
  if (!known.every(isCard)) throw new RangeError('Carte invalide');
  if (c.holes.some((h) => h && h.length !== 2)) throw new RangeError('Une main compte deux cartes');
  assertDistinct(known);
}

export function startHand(config: HandConfig): HandState {
  validateConfig(config);
  const n = config.stacks.length;
  const { small, big } = blindSeats(config.button, n);
  const bets = new Array<number>(n).fill(0);
  bets[small] = Math.min(config.smallBlind, config.stacks[small]);
  bets[big] = Math.min(config.bigBlind, config.stacks[big]);
  const state: HandState = {
    config,
    street: 'preflop',
    status: 'betting',
    toAct: -1,
    stacks: config.stacks.map((s, i) => s - bets[i]),
    streetBets: bets,
    contributed: [...bets],
    folded: new Array<boolean>(n).fill(false),
    currentBet: config.bigBlind,
    lastRaise: config.bigBlind,
    actedAt: new Array<number>(n).fill(-1),
    log: [],
    result: null,
  };
  return advance(state, big);
}

const canAct = (s: HandState, i: number) => !s.folded[i] && s.stacks[i] > 0;

/**
 * Mise à égaler par une place. Quand plus aucun adversaire ne peut agir, il suffit de couvrir le plus
 * gros tapis engagé : une blinde postée incomplète ne coûte pas la blinde entière.
 */
function betToMatch(s: HandState, seat: number): number {
  let highest = 0;
  for (let i = 0; i < s.stacks.length; i++) {
    if (i === seat || s.folded[i]) continue;
    if (s.stacks[i] > 0) return s.currentBet;
    highest = Math.max(highest, s.streetBets[i]);
  }
  return Math.max(s.streetBets[seat], Math.min(highest, s.currentBet));
}

export function legalActions(s: HandState): LegalActions | null {
  if (s.status !== 'betting') return null;
  const seat = s.toAct;
  const stack = s.stacks[seat];
  const toCall = betToMatch(s, seat) - s.streetBets[seat];
  const max = s.streetBets[seat] + stack;
  const someoneCanAnswer = s.stacks.some((_, i) => i !== seat && canAct(s, i));
  const reopened = s.actedAt[seat] < 0 || s.currentBet - s.actedAt[seat] >= s.lastRaise;
  const canIncrease = max > s.currentBet && someoneCanAnswer && reopened;
  const range = { min: Math.min(max, s.currentBet + s.lastRaise), max };
  return {
    seat,
    canFold: toCall > 0,
    canCheck: toCall === 0,
    callAmount: Math.min(toCall, stack),
    callIsAllIn: toCall >= stack,
    bet: canIncrease && s.currentBet === 0 ? range : null,
    raise: canIncrease && s.currentBet > 0 ? range : null,
  };
}

/** Rend le nouvel état, ou lève IllegalActionError sans rien modifier. */
export function applyAction(s: HandState, action: Action): HandState {
  const legal = legalActions(s);
  if (!legal) throw new IllegalActionError('Aucune action attendue');
  const { seat } = legal;
  let added = 0;
  switch (action.type) {
    case 'fold':
      if (!legal.canFold)
        throw new IllegalActionError('Rien à suivre : parole au lieu de se coucher');
      break;
    case 'check':
      if (!legal.canCheck) throw new IllegalActionError('Parole impossible face à une mise');
      break;
    case 'call':
      if (legal.canCheck) throw new IllegalActionError('Rien à suivre');
      added = legal.callAmount;
      break;
    case 'bet':
    case 'raise': {
      const range = legal[action.type];
      if (!range)
        throw new IllegalActionError(
          action.type === 'bet' ? 'Mise impossible' : 'Relance impossible',
        );
      const ok =
        Number.isSafeInteger(action.to) && action.to >= range.min && action.to <= range.max;
      if (!ok)
        throw new IllegalActionError(
          `Montant ${action.to} hors limites (${range.min} à ${range.max})`,
        );
      added = action.to - s.streetBets[seat];
      break;
    }
  }

  const to = s.streetBets[seat] + added;
  const replace = <T>(list: readonly T[], value: T): T[] =>
    list.map((x, i) => (i === seat ? value : x));
  const currentBet = Math.max(s.currentBet, to);
  const increase = to - s.currentBet;
  const next: HandState = {
    ...s,
    stacks: replace(s.stacks, s.stacks[seat] - added),
    streetBets: replace(s.streetBets, to),
    contributed: replace(s.contributed, s.contributed[seat] + added),
    folded: action.type === 'fold' ? replace(s.folded, true) : s.folded,
    currentBet,
    lastRaise: increase >= s.lastRaise ? increase : s.lastRaise,
    actedAt: replace(s.actedAt, currentBet),
    log: [
      ...s.log,
      {
        street: s.street,
        seat,
        type: action.type,
        to,
        added,
        allIn: added > 0 && added === s.stacks[seat],
        potBefore: potTotal(s),
        toCall: betToMatch(s, seat) - s.streetBets[seat],
      },
    ],
  };
  return advance(next, seat);
}

/** Donne la parole à la place suivante, change de rue ou termine la main. */
function advance(state: HandState, from: number): HandState {
  let s = state;
  let last = from;
  const n = seatCount(s);
  for (;;) {
    if (s.folded.filter((f) => !f).length === 1) return finish(s);
    const active = s.stacks.filter((_, i) => canAct(s, i)).length;
    for (let k = 1; k <= n; k++) {
      const seat = (last + k) % n;
      if (!canAct(s, seat)) continue;
      const owes = s.streetBets[seat] < betToMatch(s, seat);
      if (owes || (s.actedAt[seat] < 0 && active > 1)) return { ...s, toAct: seat };
    }
    if (s.street === 'river') return finish(s);
    const street = STREETS[STREETS.indexOf(s.street) + 1];
    if (s.config.runout.length < BOARD_SIZE[street])
      return { ...s, toAct: -1, status: 'awaiting-cards' };
    s = {
      ...s,
      street,
      streetBets: new Array<number>(n).fill(0),
      currentBet: 0,
      lastRaise: s.config.bigBlind,
      actedAt: new Array<number>(n).fill(-1),
    };
    last = s.config.button;
  }
}

function finish(s: HandState): HandState {
  const contested = s.folded.filter((f) => !f).length > 1;
  const values = s.config.holes.map((hole, i) =>
    contested && hole && !s.folded[i] ? evaluate([...hole, ...visibleBoard(s)]) : null,
  );
  const unknown = contested && values.some((v, i) => v === null && !s.folded[i]);
  return {
    ...s,
    status: 'complete',
    toAct: -1,
    result: unknown ? null : settle(s.contributed, s.folded, values, s.config.button),
  };
}

export const POSITIONS = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'] as const;
export type Position = (typeof POSITIONS)[number];

/** Position d'une place. En tête-à-tête, le bouton est nommé BTN (il poste la petite blinde). */
export function positionOf(seat: number, button: number, seats: number): Position {
  const offset = (seat - button + seats) % seats;
  if (offset === 0) return 'BTN';
  if (seats === 2) return 'BB';
  if (offset === 1) return 'SB';
  if (offset === 2) return 'BB';
  return POSITIONS[3 - (seats - offset)];
}

/** Vrai si `seat` parle après `other` à partir du flop. */
export function actsAfter(seat: number, other: number, button: number, seats: number): boolean {
  const order = (i: number) => (i - button - 1 + seats) % seats;
  return order(seat) > order(other);
}

/**
 * Main vue par une place : cartes adverses et cartes à venir effacées. Toute aide et tout adversaire
 * géré par l'ordinateur ne reçoit que cela.
 */
export function viewFor(s: HandState, seat: number): HandState {
  return {
    ...s,
    config: {
      ...s.config,
      holes: s.config.holes.map((h, i) => (i === seat ? h : null)),
      runout: visibleBoard(s),
    },
  };
}
