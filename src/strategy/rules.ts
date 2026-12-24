import { COMBOS, type Answer } from './situation.ts';
import type { SolverMove } from './solver.ts';
import type { TableState } from './table.ts';

/**
 * Règles fondées sur l'équité, pour les coups qu'aucun calcul ne couvre : surtout de 4 à 9 joueurs après le
 * flop. Elles ne bluffent pas et ne cherchent pas d'équilibre.
 */

/** Équité à partir de laquelle miser ou relancer pour la valeur, face à `rivals` joueurs. */
export const betFrom = (rivals: number): number => (1 / (rivals + 1)) ** 0.6;
export const raiseFrom = (rivals: number): number => (1 / (rivals + 1)) ** 0.4;
/** Part de son équité qu'une main touche vraiment quand il reste des mises : moins hors de position. */
const REALIZED = { inPosition: 0.95, outOfPosition: 0.85 };
/** Autour d'un seuil, on mélange : l'équité est elle-même une estimation. */
const BAND = 0.03;
const above = (x: number, from: number): number =>
  Math.min(1, Math.max(0, (x - from) / (2 * BAND) + 0.5));

export interface RuleInput {
  state: TableState;
  /** Part du pot gagnée à l'abattage par chaque paire de cartes. `NaN` : main impossible. */
  equity: Float32Array;
  range: Float32Array;
  rivals: number;
  inPosition: boolean;
  big: number;
  samples: number;
  /** Équité de chaque main avant qu'il ne reste plus de carte à venir : la rivière se réalise en entier. */
  lastStreet: boolean;
}

export function byRules(x: RuleInput): Answer {
  const { state, equity, rivals, big } = x;
  const { legal, pot, current, street } = state;
  const me = state.seats[state.toAct];
  const moves: SolverMove[] = [];
  const rows: Float32Array[] = [];
  const add = (move: SolverMove) => {
    moves.push(move);
    return rows[rows.push(new Float32Array(COMBOS)) - 1];
  };
  const passive = add({ type: legal.check ? 'check' : 'fold' });
  const calls = legal.check ? null : add({ type: 'call' });
  const total = pot + legal.call;
  // Un tapis court ne gagne, chez chacun, pas plus que ce qu'il met lui-même.
  const mine = me.put + legal.call;
  const contested = state.seats.reduce((sum, x) => sum + Math.max(0, x.put - mine), 0);
  let aggressive: Float32Array | null = null;
  if (legal.raise) {
    const [low, high] = legal.raise;
    // Deux tiers du pot ; avant le flop, trois fois la mise en cours.
    const aim =
      street > 0 ? current + (2 / 3) * total : state.raises > 0 ? 3 * current : current + 1.5 * big;
    const to = Math.round(Math.min(high, Math.max(low, aim)));
    aggressive = add({ type: 'bet', to: to > high * 0.6 ? high : to });
  }
  const price = legal.call / (total - contested);
  const realized = x.lastStreet ? 1 : x.inPosition ? REALIZED.inPosition : REALIZED.outOfPosition;
  const strong = legal.check ? betFrom(rivals) : raiseFrom(rivals);
  // Payer un tapis : toute l'équité se réalise.
  const own = legal.call >= me.stack ? 1 : realized;
  equity.forEach((e, i) => {
    if (Number.isNaN(e)) {
      rows.forEach((r) => (r[i] = NaN));
      return;
    }
    const up = aggressive ? above(e, strong) : 0;
    const on = calls ? Math.max(up, above(e * own, price)) : 1;
    if (aggressive) aggressive[i] = up;
    if (calls) calls[i] = on - up;
    passive[i] = calls ? 1 - on : 1 - up;
  });
  return {
    seat: state.toAct,
    moves,
    play: rows,
    range: x.range,
    gains: null,
    label: 'heuristique',
    method: 'regles',
    gap: null,
    iterations: x.samples,
    abstraction: { hands: COMBOS, bets: [2 / 3], sample: null, depth: 'rue' },
    distance: null,
    deadCards: false,
  };
}
/** Part minimale laissée à une main après une action que les règles lui déconseillent. */
const FLOOR = 0.05;
/** Range d'un joueur après une action jouée hors des tables, d'après les mêmes règles. */
export function narrow(answer: Answer, move: SolverMove): Float32Array {
  const same = answer.moves.findIndex((m) => m.type === move.type);
  // Une mise sans relance permise ici, ou l'inverse, ne dit rien de plus.
  if (same < 0) return answer.range;
  const row = answer.play[same];
  return answer.range.map((w, i) => (Number.isNaN(row[i]) ? 0 : w * Math.max(FLOOR, row[i])));
}
