import { categoryOf, evaluate } from '../../domain/evaluator.ts';
import { visibleBoard, type HandState } from '../../domain/hand.ts';
import { bb, t } from '../i18n.ts';
import '../styles/action.css';

const CATEGORIES = [
  t('une carte haute'),
  t('une paire'),
  t('deux paires'),
  t('un brelan'),
  t('une quinte'),
  t('une couleur'),
  t('un full'),
  t('un carré'),
  t('une quinte flush'),
];

export const winnersOf = (state: HandState): number[] => [
  ...new Set(state.result?.pots.flatMap((p) => p.winners) ?? []),
];

/** Résultat de la main, en une phrase par pot. */
export function Outcome({
  state,
  hero,
  nameOf,
}: {
  state: HandState;
  hero: number;
  nameOf: (seat: number) => string;
}) {
  if (state.status !== 'complete') return null;
  if (!state.result)
    return <p>{t('Abattage avec des cartes inconnues : le gagnant n’est pas déterminé.')}</p>;
  const board = visibleBoard(state);
  const { pots, returned, showdown } = state.result;
  const holding = (seat: number) => {
    const hole = state.config.holes[seat];
    return showdown && hole && board.length === 5
      ? ` ${t('avec {main}', { main: CATEGORIES[categoryOf(evaluate([...hole, ...board]))] })}`
      : '';
  };
  return (
    <div className="resultat" role="status">
      {pots.map((pot, i) => {
        const label = pots.length > 1 ? (i === 0 ? t('Pot principal : ') : t('Pot annexe : ')) : '';
        const [first] = pot.winners;
        return (
          <p key={i}>
            {label}
            {pot.winners.length > 1
              ? t('{x} partagés entre {noms}', {
                  x: bb(pot.amount),
                  noms: pot.winners.map(nameOf).join(', '),
                })
              : first === hero
                ? t('vous remportez {x}', { x: bb(pot.amount) })
                : t('{nom} remporte {x}', { nom: nameOf(first), x: bb(pot.amount) })}
            {holding(first)}.
          </p>
        );
      })}
      {returned && (
        <p className="nature">{t('Mise non suivie rendue : {x}.', { x: bb(returned.amount) })}</p>
      )}
    </div>
  );
}
