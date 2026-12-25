import { useEffect, useRef, useState } from 'react';
import { getPuzzleRatings, getValue, newId, recentPuzzles, setValue } from '../../storage/repo.ts';
import type { PuzzleSettings } from '../../storage/db.ts';
import {
  SCENES,
  sceneRank,
  SIDES,
  type PuzzleRef,
  type PuzzleStep,
  type SceneId,
} from '../../strategy/puzzle.ts';
import { SCENE_TEXTS } from '../../content/puzzles.ts';
import { dayNumber } from '../../training/bank.ts';
import {
  CHOICES,
  HISTORY,
  missedPuzzles,
  sideOf,
  START_RATINGS,
  worst,
  type Choice,
  type PuzzleAttempt,
} from '../../training/puzzles.ts';
import { PROVISIONAL_COUNT, type Rating } from '../../training/rating.ts';
import type { ScreenProps } from '../App.tsx';
import { now } from '../clock.ts';
import { Failure, LoadError, Page, Row } from '../components/Page.tsx';
import { VerdictMark } from '../components/Verdict.tsx';
import { useAsync, useData } from '../hooks.ts';
import { num, plural, t } from '../i18n.ts';
import { puzzleService, type Want } from '../puzzles.ts';
import { href, navigate } from '../router.ts';
import '../styles/action.css';
import '../styles/puzzles.css';
import { Player } from './puzzles/Player.tsx';
import { Weak } from './puzzles/Weak.tsx';
import { Report } from './puzzles/Report.tsx';
import { Series } from './puzzles/Series.tsx';
import { signed } from './puzzles/words.ts';

export const CHOICE_LABELS: Record<Choice, string> = {
  melange: t('Mélangé'),
  preflop: t('Préflop'),
  postflop: t('Postflop'),
};
const TABS = [
  { path: '', label: t('Classique') },
  { path: 'serie', label: t('Série') },
  { path: 'jour', label: t('Du jour') },
  { path: 'theme', label: t('Par thème') },
  { path: 'faiblesses', label: t('Mes faiblesses') },
  { path: 'bilan', label: t('Bilan') },
];
const DEFAULTS: PuzzleSettings = { choice: 'melange', minutes: 3 };

export function Puzzles({ location }: ScreenProps) {
  const [, tab = '', arg, seed] = location.segments;
  const { data, error } = useData('puzzles', async () => ({
    settings: { ...DEFAULTS, ...(await getValue<Partial<PuzzleSettings>>('puzzles')) },
  }));
  if (error) return <LoadError detail={error} />;
  const settings = data?.settings;
  const set = (patch: Partial<PuzzleSettings>) =>
    void setValue('puzzles', { ...DEFAULTS, ...settings, ...patch });
  const choice = settings?.choice;
  return (
    <Page
      title={t('Puzzles')}
      actions={
        <div className="commandes puzzle-cotes" role="group" aria-label={t('Type de puzzles')}>
          {CHOICES.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={choice === c}
              onClick={() => {
                set({ choice: c });
                // Un thème appartient à un côté : changer de côté ramène à la liste.
                if (tab === 'theme' && arg) navigate('/puzzles/theme');
                if (tab === 'revoir') navigate('/puzzles');
              }}
            >
              {CHOICE_LABELS[c]}
            </button>
          ))}
        </div>
      }
    >
      <nav className="puzzle-onglets" aria-label={t('Modes de puzzles')}>
        {TABS.map((x) => (
          <a
            key={x.path}
            href={href(x.path ? `/puzzles/${x.path}` : '/puzzles')}
            aria-current={tab === x.path ? 'page' : undefined}
            // Six onglets dépassent d'un téléphone : celui qui est ouvert reste visible.
            ref={tab === x.path ? showTab : undefined}
          >
            {x.label}
          </a>
        ))}
      </nav>
      {settings && choice && (
        <Service>
          {(version) => {
            const scene = SCENES.find((s) => s.id === arg)?.id;
            switch (tab) {
              case '':
                return <Classic choice={choice} version={version} />;
              case 'serie':
                return (
                  <Series
                    choice={choice}
                    minutes={settings.minutes}
                    onMinutes={(minutes) => set({ minutes })}
                    version={version}
                  />
                );
              case 'jour':
                return <Daily key={choice} choice={choice} version={version} />;
              case 'theme':
                return scene ? (
                  <Theme scene={scene} version={version} />
                ) : (
                  <Themes choice={choice} />
                );
              case 'faiblesses':
                return <Weak key={choice} choice={choice} version={version} />;
              case 'erreurs':
                return <Mistakes key={choice} choice={choice} version={version} />;
              case 'bilan':
                return <Report choice={choice} version={version} />;
              case 'revoir':
                return scene && /^\d{1,10}$/.test(seed ?? '') ? (
                  <Single puzzle={{ scene, seed: Number(seed) }} version={version} />
                ) : (
                  <p>{t('Ce puzzle n’existe pas.')}</p>
                );
              default:
                return <p>{t('Choisissez un mode de puzzles ci-dessus.')}</p>;
            }
          }}
        </Service>
      )}
    </Page>
  );
}

const showTab = (e: HTMLElement | null) =>
  e?.scrollIntoView({ block: 'nearest', inline: 'center' });

const today = () => dayNumber(now(), new Date().getTimezoneOffset());

/** Attend le module de calcul, puis donne la version des puzzles. */
function Service({ children }: { children: (version: string) => React.ReactNode }) {
  const { data, error } = useAsync('puzzles', () => puzzleService().version);
  useEffect(() => {
    // Une fois la réserve pleine, les puzzles du jour se préparent aussi.
    const { reserve, daily } = puzzleService();
    const day = today();
    void reserve.full.then(() => {
      for (const c of CHOICES) daily(day, c).catch(() => undefined);
    });
  }, []);
  if (error)
    return <Failure>{t('Les puzzles n’ont pas pu se charger. {e}', { e: error })}</Failure>;
  return data ? children(data) : <Preparing />;
}

export const Preparing = () => (
  <p className="chargement" role="status">
    {t('Préparation du premier puzzle…')}
  </p>
);

export interface Dealt {
  id: string;
  step: PuzzleStep;
  /** Rang dans la séance : les suivants prennent le focus. */
  rank: number;
}
/** Puzzles pris l'un après l'autre dans la réserve. */
export function useDeals(wants: () => Want, key: string) {
  const [deal, setDeal] = useState<Dealt>();
  const [error, setError] = useState('');
  const rank = useRef(0);
  const turn = useRef(0);
  const wanted = useRef(wants);
  useEffect(() => {
    wanted.current = wants;
  });
  const next = () => {
    const mine = ++turn.current;
    puzzleService()
      .reserve.take(wanted.current())
      .then(
        (step) => {
          if (mine === turn.current) setDeal({ id: newId(), step, rank: rank.current++ });
        },
        (e: Error) => mine === turn.current && setError(e.message),
      );
  };
  const start = useRef(next);
  useEffect(() => {
    start.current();
    const turns = turn;
    return () => void turns.current++;
  }, [key]);
  return { deal, error, next };
}

/** Un côté au hasard quand les deux sont mélangés. */
export const pickSide = (choice: Choice): Want =>
  choice === 'melange' ? SIDES[Number(crypto.getRandomValues(new Uint8Array(1))[0] < 128)] : choice;

export const ratingText = (r: Rating): string =>
  t(r.count < PROVISIONAL_COUNT ? '{n} ± {d}, provisoire' : '{n} ± {d}', {
    n: num(r.value),
    d: num(1.96 * r.deviation),
  });

function Classic({ choice, version }: { choice: Choice; version: string }) {
  const { deal, error, next } = useDeals(() => pickSide(choice), choice);
  const ratings = useData('cotes-puzzles', getPuzzleRatings).data ?? START_RATINGS;
  if (error) return <Failure>{error}</Failure>;
  // Le puzzle affiché reste celui d'avant tant que le nouveau côté n'est pas prêt.
  if (!deal) return <Preparing />;
  return (
    <>
      <Player
        key={deal.id}
        id={deal.id}
        first={deal.step}
        mode="classique"
        version={version}
        takeFocus={deal.rank > 0}
        next={{ label: t('Puzzle suivant'), run: next }}
        after={(a) => <RatingChange attempt={a} />}
      />
      <p className="nature puzzle-cote">
        {SIDES.map((s) => `${CHOICE_LABELS[s]} : ${ratingText(ratings[s])}`).join(' ; ')}.{' '}
        {t('Cote d’entraînement, propre à cette application.')}
      </p>
    </>
  );
}

function RatingChange({ attempt }: { attempt: PuzzleAttempt | undefined }) {
  if (!attempt?.after || !attempt.before) return null;
  const change = Math.round(attempt.after.value) - Math.round(attempt.before.value);
  return (
    <p className="puzzle-gain">
      {t('Cote {c} : {n} ({d})', {
        c: CHOICE_LABELS[sideOf(attempt.scene)].toLowerCase(),
        n: num(attempt.after.value),
        d: signed(change, 0),
      })}
      {attempt.hint && <span className="nature"> {t('indice lu, gain réduit')}</span>}
    </p>
  );
}

function Themes({ choice }: { choice: Choice }) {
  const { reserve } = puzzleService();
  return (
    <>
      {SIDES.filter((s) => choice === 'melange' || s === choice).map((side) => (
        <section key={side}>
          <h2>{CHOICE_LABELS[side]}</h2>
          <ul className="liste themes themes-larges">
            {SCENES.filter((s) => s.side === side && !reserve.masked.has(s.id)).map((s) => (
              <Row
                key={s.id}
                to={`/puzzles/theme/${s.id}`}
                title={SCENE_TEXTS[s.id].name}
                text={SCENE_TEXTS[s.id].idea}
                as="h3"
              />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Theme({ scene, version }: { scene: SceneId; version: string }) {
  const { deal, error, next } = useDeals(() => scene, scene);
  // Quitter le thème libère sa réserve.
  useEffect(() => () => puzzleService().reserve.focus(null), []);
  if (error) return <Failure>{error}</Failure>;
  if (!deal) return <Preparing />;
  return (
    <>
      <p className="page-intro">
        {t('Thème : {n}. Hors cote.', { n: SCENE_TEXTS[scene].name.toLowerCase() })}{' '}
        <a href={href('/puzzles/theme')}>{t('Changer de thème')}</a>
      </p>
      <Player
        key={deal.id}
        id={deal.id}
        first={deal.step}
        mode="concept"
        version={version}
        takeFocus={deal.rank > 0}
        next={{ label: t('Puzzle suivant'), run: next }}
      />
    </>
  );
}

function Daily({ choice, version }: { choice: Choice; version: string }) {
  // Fixé à l'ouverture : passer minuit ne remplace pas le puzzle en cours.
  const [day] = useState(today);
  const [id] = useState(newId);
  const puzzle = useAsync(`${day}-${choice}`, () => puzzleService().daily(day, choice));
  // Le résultat déjà obtenu, lu une fois : la réponse en cours ne doit pas le remplacer.
  const known = useAsync('jour', () => recentPuzzles(HISTORY));
  if (puzzle.error) return <Failure>{puzzle.error}</Failure>;
  if (!puzzle.data) return <Preparing />;
  const { scene, seed } = puzzle.data;
  const before = known.data?.find(
    (a) => a.mode === 'jour' && a.scene === scene && a.seed === seed && a.version === version,
  );
  return (
    <>
      <p className="page-intro">
        {before
          ? t('Déjà joué. Vous pouvez le refaire ; demain, un autre puzzle.')
          : t('Le même puzzle toute la journée. Hors cote.')}
      </p>
      <Player
        id={id}
        first={puzzle.data}
        mode="jour"
        version={version}
        counted={known.data && !before}
      />
    </>
  );
}

function Single({ puzzle, version }: { puzzle: PuzzleRef; version: string }) {
  const [id] = useState(newId);
  const { data, error } = useAsync(`${puzzle.scene}:${puzzle.seed}`, () =>
    puzzleService().open(puzzle),
  );
  if (error) return <Failure>{error}</Failure>;
  if (data === undefined) return <Preparing />;
  if (data === null)
    return (
      <p>
        {t('Ce puzzle vient d’une autre version de l’application et ne peut plus être rejoué.')}
      </p>
    );
  return (
    <Player
      id={id}
      first={data}
      mode="erreurs"
      counted={false}
      version={version}
      next={{ label: t('Retour au bilan'), run: () => navigate('/puzzles/bilan') }}
    />
  );
}

/** Erreurs rejouées l'une après l'autre. La liste est prise à l'ouverture. */
function Mistakes({ choice, version }: { choice: Choice; version: string }) {
  const list = useAsync(`erreurs-${choice}`, async () =>
    missedPuzzles(await recentPuzzles(HISTORY), version, choice),
  );
  const [at, setAt] = useState(0);
  const [id, setId] = useState(newId);
  const missed = list.data?.[at];
  const step = useAsync(missed ? `${missed.scene}:${missed.seed}` : null, () => {
    const { open } = puzzleService();
    const opened = open(missed!);
    // La suivante se prépare pendant que le joueur réfléchit.
    const after = list.data?.[at + 1];
    if (after) open(after).catch(() => undefined);
    return opened;
  });
  if (list.error ?? step.error) return <Failure>{list.error ?? step.error}</Failure>;
  if (list.data && !missed)
    return (
      <p>
        {list.data.length
          ? t(
              'Toutes vos erreurs sont rejouées. Celles que vous avez ratées de nouveau restent dans la liste.',
            )
          : t('Aucune erreur à rejouer pour le moment.')}{' '}
        <a href={href('/puzzles')}>{t('Jouer un puzzle')}</a>
      </p>
    );
  if (!step.data || !list.data) return <Preparing />;
  return (
    <>
      <p className="page-intro">
        {t('Erreur {n} sur {total}. Hors cote.', { n: at + 1, total: list.data.length })}
      </p>
      <Player
        key={id}
        id={id}
        first={step.data}
        mode="erreurs"
        counted={false}
        version={version}
        takeFocus={at > 0}
        next={{
          label: at + 1 < list.data.length ? t('Erreur suivante') : t('Terminer'),
          run: () => {
            setId(newId());
            setAt(at + 1);
          },
        }}
      />
    </>
  );
}

/** Puzzles d'une séance, chacun avec son verdict et un lien pour le refaire. */
export function PuzzleList({ list }: { list: readonly PuzzleAttempt[] }) {
  return (
    <ul className="liste">
      {list.map((a) => (
        <Row
          key={a.id}
          to={`/puzzles/revoir/${a.scene}/${a.seed}`}
          title={SCENE_TEXTS[a.scene].name}
          text={`${CHOICE_LABELS[SCENES[sceneRank(a.scene)].side]}, ${plural(a.verdicts.length, '{n} décision', '{n} décisions')}`}
          detail={<VerdictMark verdict={worst(a.verdicts)} />}
        />
      ))}
    </ul>
  );
}
