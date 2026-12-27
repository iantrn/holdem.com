import { useMemo } from 'react';
import { resolveScenario } from '../../domain/scenario.ts';
import { lessonById, LESSONS } from '../../content/lessons/index.ts';
import {
  allLessonProgress,
  getRating,
  getValue,
  recentAttempts,
  recentPuzzles,
  searchItems,
} from '../../storage/repo.ts';
import { dailyQuestion } from '../../training/bank.ts';
import type { DailySession } from '../../training/daily.ts';
import { puzzleTally } from '../../training/puzzles.ts';
import { PROVISIONAL_COUNT } from '../../training/rating.ts';
import { tally } from '../../training/stats.ts';
import { Cards } from '../components/Card.tsx';
import { ErrorNote, Page, Row } from '../components/Page.tsx';
import { PokerTable } from '../components/PokerTable.tsx';
import { rateText } from '../components/Rate.tsx';
import { contentsText, loadDaily, today } from '../daily.ts';
import { useData } from '../hooks.ts';
import { date, num, plural, t } from '../i18n.ts';
import { resumePath } from '../paths.ts';
import { href } from '../router.ts';

const RECENT = 300;

async function load() {
  const lessons = new Map((await allLessonProgress()).map((p) => [p.id, p]));
  const attempts = await recentAttempts(RECENT);
  return {
    lessons,
    attempts,
    puzzles: await recentPuzzles(RECENT),
    session: await loadDaily(),
    rating: await getRating(),
    hands: (await searchItems('hands', { limit: 3 })).items,
    game: (await getValue('partie')) !== undefined,
  };
}

export function Home() {
  const { data, error } = useData('accueil', load);
  const lessons = data?.lessons;
  const started = [...(lessons?.values() ?? [])]
    .filter((p) => !p.completedAt && p.block > 0 && lessonById(p.id))
    .sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const next = started
    ? lessonById(started.id)
    : LESSONS.find((l) => !lessons?.get(l.id)?.completedAt);
  const fresh = data && !data.attempts.length && !data.puzzles.length && !lessons?.size;
  return (
    <Page
      title={t('Aujourd’hui')}
      intro={
        fresh
          ? t(
              'Apprendre et pratiquer le Texas Hold’em No-Limit, seul, à votre rythme. Tout reste sur cet appareil.',
            )
          : undefined
      }
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="accueil">
        <Session session={data?.session} />
        <ul className="liste accueil-suite">
          {next && (
            <Row
              to={resumePath(next.id, lessons?.get(next.id))}
              title={
                started
                  ? t('Reprendre la leçon')
                  : fresh
                    ? t('Commencer la première leçon')
                    : t('Lire la leçon suivante')
              }
              text={next.title}
            />
          )}
          <Row
            to="/jouer"
            title={data?.game ? t('Reprendre la main') : t('Jouer')}
            text={
              data?.game
                ? t('Votre main contre les bots vous attend')
                : t('Une main complète contre des bots')
            }
          />
        </ul>
      </div>

      {data && data.attempts.length + data.puzzles.length > 0 && (
        <section>
          <div className="section-tete">
            <h2>{t('Où vous en êtes')}</h2>
            <a href={href('/statistiques')}>{t('Voir les statistiques')}</a>
          </div>
          <dl className="donnees bandeau">
            {data.attempts.length > 0 && (
              <>
                <div>
                  <dt>
                    {plural(
                      data.attempts.length,
                      'Réussite sur la dernière réponse',
                      'Réussite sur vos {n} dernières réponses',
                    )}
                  </dt>
                  <dd>{rateText(tally(data.attempts))}</dd>
                </div>
                <div>
                  <dt>
                    {data.rating.count < PROVISIONAL_COUNT ? t('Cote provisoire') : t('Cote')}
                  </dt>
                  <dd>
                    {num(data.rating.value)} ± {num(1.96 * data.rating.deviation)}
                  </dd>
                </div>
              </>
            )}
            {data.puzzles.length > 0 && (
              <div>
                <dt>
                  {plural(
                    data.puzzles.length,
                    'Réussite sur le dernier puzzle',
                    'Réussite sur vos {n} derniers puzzles',
                  )}
                </dt>
                <dd>{rateText(puzzleTally(data.puzzles))}</dd>
              </div>
            )}
          </dl>
        </section>
      )}
      {!!data?.hands.length && (
        <section>
          <h2>{t('Dernières mains')}</h2>
          <ul className="liste">
            {data.hands.map((h) => (
              <Row
                key={h.id}
                to={`/analyser/main/${h.id}`}
                title={h.title || t('Main sans titre')}
                before={<Cards cards={h.setup.holes[h.hero] ?? [null, null]} size="s" held />}
                detail={date(h.createdAt)}
              />
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}

/** La seule action proposée : une séance qui choisit à la place du joueur. */
function Session({ session }: { session: DailySession | undefined }) {
  const daily = dailyQuestion(today());
  const spot = useMemo(
    () => (daily.scenario ? resolveScenario(daily.scenario) : null),
    [daily.scenario],
  );
  const { steps = [], results = [] } = session ?? {};
  const over = steps.length > 0 && results.length >= steps.length;
  return (
    <section className="accueil-seance">
      <header>
        <div>
          <h2>{t('Séance du jour')}</h2>
          <p>
            {over
              ? t('Faite aujourd’hui. Une autre vous attend demain.')
              : contentsText(steps.slice(results.length))}
          </p>
        </div>
        <a className={over ? 'bouton bouton-clair' : 'bouton'} href={href('/seance')}>
          {over
            ? t('Voir le bilan')
            : results.length
              ? t('Reprendre à l’étape {i} sur {n}', { i: results.length + 1, n: steps.length })
              : t('Commencer la séance')}
        </a>
      </header>
      {spot && (
        <div aria-hidden="true">
          <PokerTable state={spot.state} hero={spot.scenario.hero} />
        </div>
      )}
    </section>
  );
}
