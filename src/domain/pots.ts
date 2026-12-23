import type { HandValue } from './evaluator.ts';

export interface Pot {
  amount: number;
  /** Places qui peuvent gagner ce pot. */
  eligible: number[];
}

export interface SettledPot extends Pot {
  winners: number[];
}

export interface Settlement {
  /** Mise non suivie, rendue avant tout partage. */
  returned: { seat: number; amount: number } | null;
  pots: SettledPot[];
  /** Montant reçu par place, mise rendue comprise. */
  payouts: number[];
  /** Résultat de la main par place : reçu moins engagé. */
  net: number[];
  showdown: boolean;
}

/** Part de la plus grosse contribution que personne n'a suivie. */
export function uncalledBet(contributions: readonly number[]): Settlement['returned'] {
  let seat = 0;
  for (let i = 1; i < contributions.length; i++)
    if (contributions[i] > contributions[seat]) seat = i;
  const others = contributions.filter((_, i) => i !== seat);
  const amount = contributions[seat] - Math.max(0, ...others);
  return amount > 0 ? { seat, amount } : null;
}

/** Pot principal puis pots annexes. Les mises des joueurs couchés restent dans les pots. */
export function buildPots(contributions: readonly number[], folded: readonly boolean[]): Pot[] {
  const live = contributions.map((_, i) => i).filter((i) => !folded[i] && contributions[i] > 0);
  const levels = [...new Set(live.map((i) => contributions[i]))].sort((a, b) => a - b);
  const pots: Pot[] = [];
  let previous = 0;
  for (const level of levels) {
    const amount = contributions.reduce(
      (sum, c) => sum + Math.max(0, Math.min(c, level) - previous),
      0,
    );
    pots.push({ amount, eligible: live.filter((i) => contributions[i] >= level) });
    previous = level;
  }
  // Une contribution couchée au-dessus du dernier palier appartient au dernier pot.
  const dead = contributions.reduce((sum, c) => sum + Math.max(0, c - previous), 0);
  if (dead && pots.length) pots.at(-1)!.amount += dead;
  return pots;
}

/**
 * Répartit les pots. `values[i]` est la valeur de main de la place i (null si couchée ou sans abattage).
 * Unités indivisibles : une par une à partir de la première place à gauche du bouton.
 */
export function settle(
  contributions: readonly number[],
  folded: readonly boolean[],
  values: readonly (HandValue | null)[],
  button: number,
): Settlement {
  const n = contributions.length;
  const returned = uncalledBet(contributions);
  const engaged = contributions.map((c, i) => (returned?.seat === i ? c - returned.amount : c));
  const payouts = new Array<number>(n).fill(0);
  if (returned) payouts[returned.seat] += returned.amount;
  const liveCount = folded.filter((f) => !f).length;

  const pots = buildPots(engaged, folded).map((pot): SettledPot => {
    let winners = pot.eligible;
    if (winners.length > 1) {
      const best = Math.max(...winners.map((i) => values[i] ?? -1));
      if (best < 0) throw new Error('Abattage sans main connue');
      winners = winners.filter((i) => values[i] === best);
    }
    const share = Math.floor(pot.amount / winners.length);
    let odd = pot.amount - share * winners.length;
    for (let k = 1; k <= n; k++) {
      const seat = (button + k) % n;
      if (winners.includes(seat)) payouts[seat] += share + (odd-- > 0 ? 1 : 0);
    }
    return { ...pot, winners };
  });

  return {
    returned,
    pots,
    payouts,
    net: payouts.map((p, i) => p - contributions[i]),
    showdown: liveCount > 1,
  };
}
