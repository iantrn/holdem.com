import {
  BookOpen,
  Calculator,
  ChartLine,
  House,
  LibraryBig,
  Menu as MenuIcon,
  Puzzle,
  Rewind,
  Settings,
  Spade,
  Target,
  type LucideIcon,
} from 'lucide-react';
import { Component, lazy, Suspense, useEffect, type ComponentType, type ReactNode } from 'react';
import { DEFAULT_SETTINGS } from '../storage/db.ts';
import { getSettings } from '../storage/repo.ts';
import { Pip } from './components/Card.tsx';
import { Icon } from './components/Icon.tsx';
import { ErrorNote, Loading, Page } from './components/Page.tsx';
import { Definition } from './components/Sigle.tsx';
import { useData } from './hooks.ts';
import { t } from './i18n.ts';
import { href, parseHash, useHash, type Location } from './router.ts';

export interface ScreenProps {
  location: Location;
}
const loaders: (() => Promise<unknown>)[] = [];
const screen = <T extends string>(
  load: () => Promise<Record<T, ComponentType<ScreenProps>>>,
  name: T,
) => {
  loaders.push(load);
  return lazy(() => load().then((m) => ({ default: m[name] })));
};

/** Charge les autres écrans une fois le premier affiché : changer de rubrique devient immédiat. */
function usePreload(): void {
  useEffect(() => {
    const timer = setTimeout(() => {
      void loaders.reduce(
        (before, load) => before.then(load).catch(() => undefined),
        Promise.resolve<unknown>(undefined),
      );
    }, 500);
    return () => clearTimeout(timer);
  }, []);
}

const Home = screen(() => import('./screens/Home.tsx'), 'Home');
const Stats = screen(() => import('./screens/Stats.tsx'), 'Stats');
const Library = screen(() => import('./screens/Library.tsx'), 'Library');
const SettingsScreen = screen(() => import('./screens/Settings.tsx'), 'SettingsScreen');
const Learn = screen(() => import('./screens/Learn.tsx'), 'Learn');
const Analyze = screen(() => import('./screens/Analyze.tsx'), 'Analyze');
const Play = screen(() => import('./screens/Play.tsx'), 'Play');
const Study = screen(() => import('./screens/Study.tsx'), 'Study');
const Puzzles = screen(() => import('./screens/Puzzles.tsx'), 'Puzzles');
const Exercises = screen(() => import('./screens/Exercises.tsx'), 'Exercises');
const Daily = screen(() => import('./screens/Daily.tsx'), 'Daily');

interface Area {
  path: string;
  label: string;
  icon: LucideIcon;
  screen: ComponentType<ScreenProps>;
}
/** Zones de l'application, groupées comme dans la navigation : pratiquer, comprendre, retrouver. */
const GROUPS: Area[][] = [
  [
    { path: '', label: t('Accueil'), icon: House, screen: Home },
    { path: 'apprendre', label: t('Apprendre'), icon: BookOpen, screen: Learn },
    { path: 'exercices', label: t('Exercices'), icon: Target, screen: Exercises },
    { path: 'puzzles', label: t('Puzzles'), icon: Puzzle, screen: Puzzles },
    { path: 'jouer', label: t('Jouer'), icon: Spade, screen: Play },
  ],
  [
    { path: 'analyser', label: t('Analyser'), icon: Rewind, screen: Analyze },
    { path: 'etudier', label: t('Étudier'), icon: Calculator, screen: Study },
  ],
  [
    { path: 'bibliotheque', label: t('Bibliothèque'), icon: LibraryBig, screen: Library },
    { path: 'statistiques', label: t('Statistiques'), icon: ChartLine, screen: Stats },
  ],
  [{ path: 'parametres', label: t('Paramètres'), icon: Settings, screen: SettingsScreen }],
];
const AREAS = GROUPS.flat();
/** Sur téléphone, la barre basse montre ces zones ; les autres sont dans « Plus ». */
const MOBILE = ['', 'apprendre', 'exercices', 'puzzles', 'jouer'];

function Menu() {
  return (
    <Page title={t('Toutes les rubriques')}>
      <ul className="liste menu-liste">
        {AREAS.map((a) => (
          <li key={a.path}>
            <Icon of={a.icon} />
            <a className="lien-ligne" href={href('/' + a.path)}>
              {a.label}
            </a>
          </li>
        ))}
      </ul>
    </Page>
  );
}

function NotFound() {
  return (
    <Page
      title={t('Page introuvable')}
      intro={t("Cette adresse ne correspond à aucun écran de l'application.")}
    >
      <p>
        <a className="bouton" href={href('/')}>
          {t("Aller à l'accueil")}
        </a>
      </p>
    </Page>
  );
}

function useSettings(): void {
  const { data: settings = DEFAULT_SETTINGS } = useData('settings', getSettings);
  const { theme, deck, motion, textSize, shortcuts } = settings;
  useEffect(() => {
    const root = document.documentElement;
    const dark = window.matchMedia('(prefers-color-scheme: dark)');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      const isDark = theme === 'sombre' || (theme === 'auto' && dark.matches);
      root.dataset.theme = isDark ? 'dark' : 'light';
      root.dataset.motion = motion === 'reduit' || still.matches ? 'reduce' : 'full';
      root.dataset.deck = deck;
      root.dataset.text = textSize;
      root.dataset.shortcuts = shortcuts;
    };
    apply();
    dark.addEventListener('change', apply);
    still.addEventListener('change', apply);
    return () => {
      dark.removeEventListener('change', apply);
      still.removeEventListener('change', apply);
    };
  }, [theme, deck, motion, textSize, shortcuts]);
}

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <Page title={t("Cet écran n'a pas pu s'afficher")}>
        <ErrorNote>{this.state.error.message}</ErrorNote>
        <p>
          <button type="button" className="bouton" onClick={() => window.location.reload()}>
            {t('Recharger la page')}
          </button>
        </p>
      </Page>
    );
  }
}

export function App() {
  const hash = useHash();
  const location = parseHash(hash);
  const [area = ''] = location.segments;
  // La séance du jour s'ouvre depuis l'accueil et en fait partie.
  const daily = area === 'seance';
  const zone = daily ? '' : area;
  const Screen = daily ? Daily : AREAS.find((a) => a.path === area)?.screen;
  useSettings();
  usePreload();
  const link = ({ path, label, icon }: Area, withIcon: boolean) => (
    <a key={path} href={href('/' + path)} aria-current={zone === path ? 'page' : undefined}>
      {withIcon && <Icon of={icon} />}
      {label}
    </a>
  );
  return (
    <div className="appli">
      <a
        className="evitement"
        href="#contenu"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('contenu')?.focus();
        }}
      >
        {t('Aller au contenu')}
      </a>
      <nav className="nav" aria-label={t('Rubriques')}>
        <a className="marque" href={href('/')}>
          <span className="marque-carte">
            <Pip suit={0} />
          </span>
          <span className="marque-nom">Holdem Solo</span>
        </a>
        <div className="nav-liens">
          {GROUPS.map((group) => (
            <div key={group[0].path} className="nav-groupe">
              {group.map((a) => link(a, false))}
            </div>
          ))}
        </div>
      </nav>
      <main id="contenu" tabIndex={-1}>
        <Boundary key={hash}>
          <Suspense fallback={<Loading />}>
            {area === 'menu' ? <Menu /> : Screen ? <Screen location={location} /> : <NotFound />}
          </Suspense>
        </Boundary>
      </main>
      <Definition />
      <nav className="nav-basse" aria-label={t('Rubriques principales')}>
        {AREAS.filter((a) => MOBILE.includes(a.path)).map((a) => link(a, true))}
        <a
          href={href('/menu')}
          aria-current={area === 'menu' || !MOBILE.includes(zone) ? 'page' : undefined}
        >
          <Icon of={MenuIcon} />
          {t('Plus')}
        </a>
      </nav>
    </div>
  );
}
