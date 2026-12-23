import type { Card } from '../domain/cards.ts';
import type { Combos } from './ranges.ts';
import { describeHand, type Draw, type MadeHand } from './strength.ts';

/** Équité minimale pour suivre `bet` dans un pot de `pot` (avant la mise). */
export const requiredEquity = (pot: number, bet: number): number => bet / (pot + 2 * bet);

/** Fréquence de fold qui rend un bluff sans équité rentable. */
export const breakEvenFolds = (pot: number, bet: number): number => bet / (pot + bet);

/** Fréquence minimale de défense : complément du seuil de rentabilité du bluff. */
export const minimumDefense = (pot: number, bet: number): number => pot / (pot + bet);

/** Part de bluffs qui rend un adversaire indifférent entre suivre et se coucher à la rivière. */
export const balancedBluffShare = requiredEquity;

/** Gain futur moyen nécessaire pour rentabiliser un appel avec `equity` de chances de compléter. */
export const impliedNeeded = (pot: number, bet: number, equity: number): number =>
  Math.max(0, (bet * (1 - equity)) / equity - pot - bet);

/** Probabilité exacte de toucher au moins une carte utile en `draws` cartes, `unseen` cartes non vues. */
export function hitChance(outs: number, unseen: number, draws: 1 | 2): number {
  if (outs < 0 || outs > unseen || unseen < 2) throw new RangeError('Nombre de cartes impossible');
  const miss = (unseen - outs) / unseen;
  return draws === 1 ? 1 - miss : 1 - (miss * (unseen - outs - 1)) / (unseen - 1);
}

/** Taille de mise constante, en part du pot, qui engage le tapis en `streets` mises. */
export function evenSizing(pot: number, stack: number, streets: number): number {
  return ((1 + (2 * stack) / pot) ** (1 / streets) - 1) / 2;
}

export interface Breakdown {
  /** Combinaisons pondérées. */
  total: number;
  made: Map<MadeHand, number>;
  draws: Map<Draw, number>;
}

/** Répartit les combinaisons d'une range selon la main faite et les tirages sur un tableau. */
export function breakdown(combos: Combos, board: readonly Card[]): Breakdown {
  const made = new Map<MadeHand, number>();
  const draws = new Map<Draw, number>();
  let total = 0;
  for (let i = 0; i < combos.a.length; i++) {
    const w = combos.weight[i];
    const hand = describeHand([combos.a[i], combos.b[i]], board);
    total += w;
    made.set(hand.made, (made.get(hand.made) ?? 0) + w);
    for (const d of hand.draws) draws.set(d, (draws.get(d) ?? 0) + w);
  }
  return { total, made, draws };
}
