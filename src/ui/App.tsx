import { Component, lazy, Suspense, useEffect, type ComponentType, type ReactNode } from 'react';
import { DEFAULT_SETTINGS } from '../storage/db.ts';
import { getSettings } from '../storage/repo.ts';
import { ErrorNote, Loading, Page } from './components/Page.tsx';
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
const Exercises = screen(() => import('./screens/Exercises.tsx'), 'Exercises');

/** Zones de l'application. L'ordre est celui de la navigation. */
const AREAS: { path: string; label: string; screen: ComponentType<ScreenProps> }[] = [
  { path: '', label: t('Accueil'), screen: Home },
  { path: 'apprendre', label: t('Apprendre'), screen: Learn },
  { path: 'exercices', label: t('Exercices'), screen: Exercises },
  { path: 'jouer', label: t('Jouer'), screen: Play },
  { path: 'analyser', label: t('Analyser'), screen: Analyze },
  { path: 'etudier', label: t('Étudier'), screen: Study },
  { path: 'bibliotheque', label: t('Bibliothèque'), screen: Library },
  { path: 'statistiques', label: t('Statistiques'), screen: Stats },
  { path: 'parametres', label: t('Paramètres'), screen: SettingsScreen },
];
/** Sur téléphone, la barre basse montre ces zones ; les autres sont dans « Plus ». */
const MOBILE = ['', 'apprendre', 'exercices', 'jouer'];

function Menu() {
  return (
    <Page title={t('Toutes les rubriques')}>
      <ul className="menu-liste">
        {AREAS.map((a) => (
          <li key={a.path}>
            <a href={href('/' + a.path)}>{a.label}</a>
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
        <a href={href('/')}>{t("Aller à l'accueil")}</a>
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
  const current = AREAS.find((a) => a.path === area);
  const Screen = current?.screen;
  useSettings();
  usePreload();
  const link = (path: string, label: string) => (
    <a key={path} href={href('/' + path)} aria-current={area === path ? 'page' : undefined}>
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
          Holdem Solo
        </a>
        <div className="nav-liens">{AREAS.map((a) => link(a.path, a.label))}</div>
      </nav>
      <main id="contenu" tabIndex={-1}>
        <Boundary key={hash}>
          <Suspense fallback={<Loading />}>
            {area === 'menu' ? <Menu /> : Screen ? <Screen location={location} /> : <NotFound />}
          </Suspense>
        </Boundary>
      </main>
      <nav className="nav-basse" aria-label={t('Rubriques principales')}>
        {AREAS.filter((a) => MOBILE.includes(a.path)).map((a) => link(a.path, a.label))}
        <a
          href={href('/menu')}
          aria-current={area === 'menu' || !MOBILE.includes(area) ? 'page' : undefined}
        >
          {t('Plus')}
        </a>
      </nav>
    </div>
  );
}
