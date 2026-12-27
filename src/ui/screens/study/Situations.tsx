import type { Street } from '../../../domain/hand.ts';
import { Row } from '../../components/Page.tsx';
import { SeatPlan } from '../../components/SeatPlan.tsx';
import { StreetMark } from '../../components/StreetMark.tsx';
import { t } from '../../i18n.ts';

const at = (path: string, query: Record<string, string>) =>
  `/etudier/${path}?${new URLSearchParams(query).toString()}`;
const FLOP = 'Qs Jh 2h';

/** Une situation par ligne : le bon solveur s'ouvre prérempli, et l'exemple se modifie sur place. */
const GROUPS: {
  title: string;
  rows: [to: string, title: string, text: string, sign: number | Street][];
}[] = [
  {
    title: t('Avant le flop'),
    rows: [
      [
        at('preflop', { situation: 'tete-a-tete-100' }),
        t('En tête-à-tête'),
        t('De 15 à 200 bb, solutions déjà calculées'),
        2,
      ],
      [
        at('preflop', { situation: 'bb-face-btn' }),
        t('À une table de six'),
        t('100 bb, un ouvreur contre un joueur, solutions déjà calculées'),
        6,
      ],
      [
        at('table', { joueurs: '9' }),
        t('À une autre table'),
        t('De 2 à 9 joueurs, tapis et antes au choix, parole par parole'),
        9,
      ],
      [
        at('table', { format: 'mtt', joueurs: '9' }),
        t('En tournoi'),
        t('Tapis de 30 bb et ante ; places payées et primes au choix'),
        9,
      ],
    ],
  },
  {
    title: t('Après le flop, à deux'),
    rows: [
      [
        at('solveur', { tableau: FLOP }),
        t('Au flop'),
        t('Range contre range, équilibre calculé'),
        'flop',
      ],
      [
        at('solveur', { tableau: `${FLOP} 8d` }),
        t('Au turn'),
        t('Plus rapide qu’un flop : une seule carte reste à venir'),
        'turn',
      ],
      [
        at('solveur', { tableau: `${FLOP} 8d 3c` }),
        t('À la rivière'),
        t('Le calcul le plus rapide : plus aucune carte à venir'),
        'river',
      ],
    ],
  },
  {
    title: t('Après le flop, à trois joueurs ou plus'),
    rows: [
      [
        at('table', { joueurs: '6', ligne: 'f f f 250 c c', tableau: FLOP }),
        t('Au flop, au turn ou à la rivière'),
        t('Un coup complet, avec la méthode et la fiabilité de chaque réponse'),
        6,
      ],
    ],
  },
];

export const Situations = () => (
  <>
    {GROUPS.map((g) => (
      <section key={g.title}>
        <h2>{g.title}</h2>
        <ul className="liste">
          {g.rows.map(([to, title, text, sign]) => (
            <Row
              key={to}
              to={to}
              title={title}
              text={text}
              before={
                typeof sign === 'number' ? <SeatPlan seats={sign} /> : <StreetMark street={sign} />
              }
            />
          ))}
        </ul>
      </section>
    ))}
  </>
);
