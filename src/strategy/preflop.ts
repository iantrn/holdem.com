import { positionOf, type HandConfig, type LogEntry, type Position } from '../domain/hand.ts';
import {
  chartById,
  facingOpenChart,
  facingThreeBetChart,
  openingChart,
  type Chart,
} from './charts.ts';

export type PreflopSpot =
  'ouverture' | 'option' | 'face-ouverture' | 'face-sur-relance' | 'face-4-bet' | 'face-a-froid';

/** Ce qu'une place a devant elle avant le flop, d'après les seules actions publiques. */
export interface PreflopNode {
  spot: PreflopSpot;
  position: Position;
  /** Dernière place à avoir relancé, -1 si personne. */
  raiser: number;
  /** Joueurs entrés sans relancer, au tour en cours. */
  limpers: number;
  callers: number;
  /** Charte applicable, null si aucune ne couvre la situation. */
  chart: Chart | null;
}

/** `log` contient les actions qui précèdent la décision de `seat`. */
export function preflopNode(
  config: HandConfig,
  log: readonly LogEntry[],
  seat: number,
): PreflopNode {
  const seats = config.stacks.length;
  const position = positionOf(seat, config.button, seats);
  const before = log.filter((e) => e.street === 'preflop');
  const raises = before.filter((e) => e.type === 'raise' || e.type === 'bet');
  const last = raises.at(-1);
  const raiser = last?.seat ?? -1;
  const calls = (from: number) => before.slice(from).filter((e) => e.type === 'call').length;
  const callers = last ? calls(before.indexOf(last) + 1) : 0;
  const base = { position, raiser, limpers: last ? 0 : calls(0), callers };
  const opened = raises.some((e) => e.seat === seat);
  if (!raises.length)
    return position === 'BB'
      ? {
          ...base,
          spot: 'option',
          chart: chartById(seats === 2 ? 'tete-a-tete-bb' : 'bb-face-sb')!,
        }
      : { ...base, spot: 'ouverture', chart: openingChart(position, seats) };
  const opener = positionOf(raiser, config.button, seats);
  // Entré sans relancer, puis relancé : aucune charte ne décrit ce cas.
  if (raises.length === 1 && before.some((e) => e.seat === seat && e.type === 'call'))
    return { ...base, spot: 'face-ouverture', chart: null };
  if (raises.length === 1)
    return { ...base, spot: 'face-ouverture', chart: facingOpenChart(position, opener, seats) };
  if (raises.length === 2 && opened) {
    const blind = opener === 'SB' || (opener === 'BB' && position !== 'SB');
    return { ...base, spot: 'face-sur-relance', chart: facingThreeBetChart(blind) };
  }
  if (raises.length >= 3 && opened)
    return { ...base, spot: 'face-4-bet', chart: chartById('face-4-bet')! };
  return { ...base, spot: 'face-a-froid', chart: chartById('face-4-bet')! };
}
