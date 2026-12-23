import type { ReactNode } from 'react';
import type { ScreenProps } from '../App.tsx';
import { Page } from '../components/Page.tsx';
import { t } from '../i18n.ts';
import { href } from '../router.ts';
import '../styles/study.css';
import { Charts } from './study/Charts.tsx';
import { Combos } from './study/Combos.tsx';
import { Equity } from './study/Equity.tsx';
import { Odds } from './study/Odds.tsx';
import { PushFold } from './study/PushFold.tsx';
import { Ranges } from './study/Ranges.tsx';
import { Solver } from './study/Solver.tsx';

const TOOLS: {
  path: string;
  title: string;
  intro: string;
  render: (p: ScreenProps) => ReactNode;
}[] = [
  {
    path: 'chartes',
    title: t('Chartes préflop'),
    intro: t('Quelles mains ouvrir, relancer ou suivre, selon la position et l’action.'),
    render: ({ location }) => <Charts id={location.segments[2]} />,
  },
  {
    path: 'ranges',
    title: t('Mes ranges'),
    intro: t('Peindre une range sur la grille, l’enregistrer, la comparer.'),
    render: ({ location }) => (
      <Ranges key={location.segments[2]} id={location.segments[2]} query={location.query} />
    ),
  },
  {
    path: 'equite',
    title: t('Équité'),
    intro: t('Vos chances contre une main ou une range, de deux à six joueurs.'),
    render: ({ location }) => <Equity query={location.query} />,
  },
  {
    path: 'solveur',
    title: t('Solveur'),
    intro: t('L’équilibre d’un flop, d’un turn ou d’une rivière, range contre range.'),
    render: ({ location }) => <Solver query={location.query} />,
  },
  {
    path: 'cotes',
    title: t('Cote, tirages et tailles'),
    intro: t('Cote du pot, cartes utiles, gain futur nécessaire, rapport tapis/pot.'),
    render: () => <Odds />,
  },
  {
    path: 'combinaisons',
    title: t('Combinaisons'),
    intro: t('Ce qu’une range contient vraiment sur un tableau donné.'),
    render: () => <Combos />,
  },
  {
    path: 'tapis-courts',
    title: t('Tapis courts en tête-à-tête'),
    intro: t('Tapis ou fold : l’équilibre calculé, de 2 à 20 grosses blindes.'),
    render: () => <PushFold />,
  },
];

export function Study(props: ScreenProps) {
  const [, section] = props.location.segments;
  const tool = TOOLS.find((x) => x.path === section);
  if (tool)
    return (
      <Page title={tool.title} intro={tool.intro} back={{ to: '/etudier', label: t('Étudier') }}>
        {tool.render(props)}
      </Page>
    );
  return (
    <Page
      title={section ? t('Outil introuvable') : t('Étudier')}
      intro={t('Des outils de calcul et d’exploration. Chaque résultat précise sa méthode.')}
    >
      <ul className="outils">
        {TOOLS.map((x) => (
          <li key={x.path}>
            <h2>
              <a href={href(`/etudier/${x.path}`)}>{x.title}</a>
            </h2>
            <p>{x.intro}</p>
          </li>
        ))}
      </ul>
    </Page>
  );
}
