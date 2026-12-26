import type { ReactNode } from 'react';
import type { ScreenProps } from '../App.tsx';
import { chartRanges, CHARTS } from '../../strategy/charts.ts';
import { Page, Row } from '../components/Page.tsx';
import { RangePreview } from '../components/RangeGrid.tsx';
import { t } from '../i18n.ts';
import { href } from '../router.ts';
import '../styles/study.css';
import { Charts } from './study/Charts.tsx';
import { Combos } from './study/Combos.tsx';
import { Equity } from './study/Equity.tsx';
import { Odds } from './study/Odds.tsx';
import { Preflop } from './study/Preflop.tsx';
import { PushFold } from './study/PushFold.tsx';
import { Ranges } from './study/Ranges.tsx';
import { Situations } from './study/Situations.tsx';
import { Solver } from './study/Solver.tsx';
import { TableSolver } from './study/TableSolver.tsx';

const TOOLS: {
  path: string;
  title: string;
  intro: string;
  render: (p: ScreenProps) => ReactNode;
  /** Absent de la liste : on y arrive par « Résoudre une situation ». */
  solver?: true;
}[] = [
  {
    path: 'chartes',
    title: t('Chartes préflop'),
    intro: t('Quelles mains ouvrir, relancer ou suivre, selon la position et l’action'),
    render: ({ location }) => (
      <Charts id={location.segments[2]} memory={location.segments[3] === 'memoire'} />
    ),
  },
  {
    path: 'ranges',
    title: t('Mes ranges'),
    intro: t('Peindre une range sur la grille, l’enregistrer, la comparer'),
    render: ({ location }) => (
      <Ranges key={location.segments[2]} id={location.segments[2]} query={location.query} />
    ),
  },
  {
    path: 'equite',
    title: t('Équité'),
    intro: t('Vos chances contre une main ou une range, de deux à six joueurs'),
    render: ({ location }) => <Equity query={location.query} />,
  },
  {
    path: 'resoudre',
    title: t('Résoudre une situation'),
    intro: t('Préflop, flop, turn ou rivière, de 2 à 9 joueurs : le bon solveur s’ouvre prérempli'),
    render: () => <Situations />,
  },
  {
    path: 'preflop',
    solver: true,
    title: t('Solveur préflop'),
    intro: t('Les décisions d’avant le flop, déjà résolues, puis la suite en une seconde'),
    render: ({ location }) => <Preflop query={location.query} />,
  },
  {
    path: 'solveur',
    solver: true,
    title: t('Solveur'),
    intro: t('L’équilibre d’un flop, d’un turn ou d’une rivière, range contre range'),
    render: ({ location }) => (
      <Solver key={location.segments[2]} id={location.segments[2]} query={location.query} />
    ),
  },
  {
    path: 'table',
    solver: true,
    title: t('Solveur de table, de 2 à 9 joueurs'),
    intro: t('Un coup complet, décision par décision, avec la méthode et la fiabilité de chacune'),
    render: ({ location }) => <TableSolver query={location.query} />,
  },
  {
    path: 'cotes',
    title: t('Cote, tirages et tailles'),
    intro: t('Cote du pot, cartes utiles, gain futur nécessaire, rapport tapis/pot'),
    render: () => <Odds />,
  },
  {
    path: 'combinaisons',
    title: t('Combinaisons'),
    intro: t('Ce qu’une range contient vraiment sur un tableau donné'),
    render: () => <Combos />,
  },
  {
    path: 'tapis-courts',
    title: t('Tapis courts en tête-à-tête'),
    intro: t('Tapis ou fold : l’équilibre calculé, de 2 à 20 grosses blindes'),
    render: () => <PushFold />,
  },
];

const [first, ...others] = TOOLS;

export function Study(props: ScreenProps) {
  const [, section] = props.location.segments;
  const tool = TOOLS.find((x) => x.path === section);
  if (tool)
    return (
      <Page
        title={tool.title}
        intro={tool.intro}
        back={
          tool.solver
            ? { to: '/etudier/resoudre', label: t('Résoudre une situation') }
            : { to: '/etudier', label: t('Étudier') }
        }
      >
        {tool.render(props)}
      </Page>
    );
  return (
    <Page
      title={section ? t('Outil introuvable') : t('Étudier')}
      intro={t('Des outils de calcul et d’exploration. Chaque résultat précise sa méthode.')}
    >
      <div className="outils">
        <section className="porte-forte">
          <div>
            <h2>{first.title}</h2>
            <p>{first.intro}</p>
          </div>
          <RangePreview
            layers={[{ range: chartRanges(CHARTS[0]).raise, tone: 'fort', label: '' }]}
          />
          <p className="nature">{CHARTS[0].title}</p>
          <a className="bouton" href={href(`/etudier/${first.path}`)}>
            {t('Ouvrir les chartes')}
          </a>
        </section>
        <ul className="liste">
          {others
            .filter((x) => !x.solver)
            .map((x) => (
              <Row key={x.path} to={`/etudier/${x.path}`} title={x.title} text={x.intro} as="h2" />
            ))}
        </ul>
      </div>
    </Page>
  );
}
