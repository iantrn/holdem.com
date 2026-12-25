import type { HandState } from '../../../domain/hand.ts';
import type { PuzzleAsk, PuzzleMove, PuzzleStep } from '../../../strategy/puzzle.ts';
import { bb, num, pct, t } from '../../i18n.ts';
import { STREET_LABELS } from '../../labels.ts';

/** Une action proposée, avec sa taille en part du pot après le flop. */
export function moveText(o: PuzzleMove, ask: PuzzleAsk, s: HandState): string {
  if (o.type === 'fold') return t('Se coucher');
  if (o.type === 'check') return t('Parole');
  if (o.type === 'call')
    return o.allIn
      ? t('Suivre à tapis, {x}', { x: bb(ask.call) })
      : t('Suivre {x}', { x: bb(ask.call) });
  if (o.allIn) return t('Tapis, {x}', { x: bb(o.to) });
  if (o.type === 'raise') return t('Relancer à {x}', { x: bb(o.to) });
  const part = (o.to - s.streetBets[s.toAct]) / ask.pot;
  return t('Miser {x} ({p} du pot)', { x: bb(o.to), p: pct(part, 0) });
}

/** Même action, en deux mots, pour un tableau. */
export function shortMove(o: PuzzleMove): string {
  if (o.type === 'fold') return t('Se coucher');
  if (o.type === 'check') return t('Parole');
  if (o.type === 'call') return t('Suivre');
  if (o.allIn) return t('Tapis');
  return o.type === 'raise'
    ? t('Relancer à {x}', { x: bb(o.to) })
    : t('Miser {x}', { x: bb(o.to) });
}

/** Moment de la décision. Ne dit rien de la réponse : le nom du scénario vient après. */
export function momentOf(step: PuzzleStep): string {
  const { ask, states } = step;
  const s = states.at(-1)!;
  if (step.side === 'preflop') {
    const raises = s.log.filter((e) => e.type === 'raise' || e.type === 'bet').length;
    if (raises === 0) return t('Préflop, personne n’a relancé');
    if (raises === 1) return t('Préflop, face à une relance');
    return raises === 2 ? t('Préflop, face à une sur-relance') : t('Préflop, face à un 4-bet');
  }
  const street = STREET_LABELS[s.street];
  if (!ask || ask.call === 0) return t('{rue}, à vous de parler', { rue: street });
  const last = s.log.at(-1);
  return last?.type === 'raise'
    ? t('{rue}, face à une relance', { rue: street })
    : t('{rue}, face à une mise', { rue: street });
}

/** Table calculée avec deux actions seulement : tapis ou fold. */
export const jamsOnly = (step: PuzzleStep): boolean => /-\d+t$/.test(step.table);

/** Partie d'où vient la situation : « Tournoi, 30 bb ». */
export function formatOf(step: PuzzleStep): string {
  const game = gameOf(step);
  return jamsOnly(step) ? t('{jeu}, tapis ou fold', { jeu: game }) : game;
}

/** Décision lue dans une solution préflop à deux joueurs, calculée avec de vrais flops. */
export const solvedBefore = (step: PuzzleStep): boolean => step.table.startsWith('flops-');

function gameOf(step: PuzzleStep): string {
  const stack = bb(step.states[0].config.stacks[0]);
  const [kind] = step.table.split('-');
  switch (kind) {
    case 'mtt':
      return t('Tournoi, {x}, ante de 1 bb', { x: stack });
    case 'sng':
      return t('Tournoi à une table, {x}, trois places payées', { x: stack });
    case 'spin':
      return t('Trois joueurs, {x}', { x: stack });
    default: {
      const { config, contributed, streetBets } = step.states[0];
      if (config.stacks.length === 2) return t('Tête-à-tête, {x}', { x: stack });
      if (contributed.some((c, i) => c > streetBets[i]))
        return t('Tournoi, {x}, ante de 1 bb', { x: stack });
      return step.rake
        ? t('Cash, {x}, commission de {p}', { x: stack, p: pct(step.rake.rate, 0) })
        : t('Cash, {x}, sans commission', { x: stack });
    }
  }
}

export const signed = (x: number, digits = 2): string =>
  (x > 0 ? '+' : x < 0 ? '−' : '') + num(Math.abs(x), digits);

/** D'où vient l'équité requise. En tournoi à prix, la cote du pot n'est qu'un minimum. */
export const needBasis = (step: PuzzleStep): string =>
  step.table.startsWith('sng')
    ? t('exact en jetons ; les places payées en demandent davantage')
    : step.rake
      ? t('exact, d’après la cote du pot, commission comprise')
      : t('exact, d’après la cote du pot');
