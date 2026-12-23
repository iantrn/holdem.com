import type { Card } from './cards.ts';

/**
 * Valeur d'une main : entier, plus grand = plus fort, égalité = partage.
 * Bits 20 et plus : catégorie. Puis cinq rangs départageants de 4 bits, du plus au moins important.
 */
export type HandValue = number;

export const Category = {
  HighCard: 0,
  Pair: 1,
  TwoPair: 2,
  Trips: 3,
  Straight: 4,
  Flush: 5,
  FullHouse: 6,
  Quads: 7,
  StraightFlush: 8,
} as const;

const SIZE = 1 << 13;
/** Nombre de rangs dans un masque de 13 bits. */
const POP = new Uint8Array(SIZE);
/** Rang le plus haut du masque (0 si vide). */
const TOP = new Uint8Array(SIZE);
/** Rang haut de la meilleure suite, ou 0. La quinte à l'as bas vaut 3 (le cinq). */
const STRAIGHT = new Uint8Array(SIZE);
/** Les cinq rangs les plus hauts, 4 bits chacun. */
const TOP5 = new Uint32Array(SIZE);
const WHEEL = 0b1000000001111;

for (let m = 1; m < SIZE; m++) {
  POP[m] = POP[m >> 1] + (m & 1);
  TOP[m] = 31 - Math.clz32(m);
  for (let high = 12; high >= 4; high--) {
    const run = 0b11111 << (high - 4);
    if ((m & run) === run) {
      STRAIGHT[m] = high;
      break;
    }
  }
  if (!STRAIGHT[m] && (m & WHEEL) === WHEEL) STRAIGHT[m] = 3;
  let packed = 0;
  let shift = 16;
  for (let r = 12; r >= 0 && shift >= 0; r--) {
    if (m & (1 << r)) {
      packed |= r << shift;
      shift -= 4;
    }
  }
  TOP5[m] = packed;
}

/** Évalue à partir des masques de rangs par couleur (5 à 7 cartes au total). */
export function evaluateMasks(s0: number, s1: number, s2: number, s3: number): HandValue {
  const flush = POP[s0] >= 5 ? s0 : POP[s1] >= 5 ? s1 : POP[s2] >= 5 ? s2 : POP[s3] >= 5 ? s3 : 0;
  if (flush) {
    // Avec 7 cartes au plus, une couleur exclut carré et full.
    const high = STRAIGHT[flush];
    return high ? (8 << 20) | (high << 16) : (5 << 20) | TOP5[flush];
  }
  const any = s0 | s1 | s2 | s3;
  const quads = s0 & s1 & s2 & s3;
  if (quads) {
    const q = TOP[quads];
    return (7 << 20) | (q << 16) | (TOP[any & ~(1 << q)] << 12);
  }
  const odd = s0 ^ s1 ^ s2 ^ s3;
  const multiple = (s0 & s1) | (s2 & s3) | ((s0 | s1) & (s2 | s3));
  const trips = multiple & odd;
  const pairs = multiple & ~odd;
  if (trips) {
    const three = TOP[trips];
    const rest = (trips & ~(1 << three)) | pairs;
    if (rest) return (6 << 20) | (three << 16) | (TOP[rest] << 12);
  }
  const straight = STRAIGHT[any];
  if (straight) return (4 << 20) | (straight << 16);
  if (trips) {
    const three = TOP[trips];
    const kickers = TOP5[any & ~(1 << three)];
    return (3 << 20) | (three << 16) | ((kickers >> 4) & 0xff00);
  }
  if (pairs) {
    const high = TOP[pairs];
    const others = pairs & ~(1 << high);
    if (others) {
      const low = TOP[others];
      const kicker = TOP[any & ~(1 << high) & ~(1 << low)];
      return (2 << 20) | (high << 16) | (low << 12) | (kicker << 8);
    }
    const kickers = TOP5[any & ~(1 << high)];
    return (1 << 20) | (high << 16) | ((kickers >> 4) & 0xfff0);
  }
  return TOP5[any];
}

const masks = new Int32Array(4);

/** Meilleure main de cinq cartes parmi 5 à 7 cartes distinctes. */
export function evaluate(cards: readonly Card[]): HandValue {
  if (cards.length < 5 || cards.length > 7)
    throw new RangeError(`Il faut 5 à 7 cartes, reçu ${cards.length}`);
  masks.fill(0);
  for (const c of cards) {
    const bit = 1 << (c >> 2);
    if (masks[c & 3] & bit) throw new RangeError('La même carte apparaît deux fois');
    masks[c & 3] |= bit;
  }
  return evaluateMasks(masks[0], masks[1], masks[2], masks[3]);
}

export const categoryOf = (v: HandValue): number => v >> 20;

/** Les rangs départageants, du plus au moins important, limités à ceux qui comptent. */
export function tiebreakers(v: HandValue): number[] {
  const count = [5, 4, 3, 3, 1, 5, 2, 2, 1][categoryOf(v)];
  return Array.from({ length: count }, (_, i) => (v >> (16 - 4 * i)) & 15);
}

/** Les cinq cartes qui forment la meilleure main, pour l'affichage. */
export function bestFive(cards: readonly Card[]): Card[] {
  const target = evaluate(cards);
  if (cards.length === 5) return [...cards];
  for (let i = 0; i < cards.length; i++) {
    const rest = cards.filter((_, k) => k !== i);
    if (evaluate(rest) === target) return bestFive(rest);
  }
  throw new Error('Impossible : aucune sous-main équivalente');
}
