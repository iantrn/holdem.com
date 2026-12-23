import { useMemo } from 'react';
import { resolveScenario } from '../../domain/scenario.ts';
import { lessonById, LESSONS } from '../../content/lessons/index.ts';
import {
  allLessonProgress,
  dueReviews,
  getRating,
  getValue,
  recentAttempts,
  searchItems,
} from '../../storage/repo.ts';
import { dailyQuestion, dayNumber } from '../../training/bank.ts';
import { PROVISIONAL_COUNT } from '../../training/rating.ts';
import { tally, weakConcepts } from '../../training/stats.ts';
import { now } from '../clock.ts';
import { Cards } from '../components/Card.tsx';
import { ErrorNote, Page, Row } from '../components/Page.tsx';
import { PokerTable } from '../components/PokerTable.tsx';
import { rateText } from '../components/Rate.tsx';
import { useData } from '../hooks.ts';
import { date, num, plural, t } from '../i18n.ts';
import { CONCEPT_LABELS } from '../labels.ts';
import { drillPath, resumePath } from '../paths.ts';
import { href } from '../router.ts';

const RECENT = 300;

async function load() {
  const lessons = new Map((await allLessonProgress()).map((p) => [p.id, p]));
  const attempts = await recentAttempts(RECENT);
  return {
    lessons,
    attempts,
    due: (await dueReviews(now())).length,
    rating: await getRating(),
    hands: (await searchItems('hands', { limit: 3 })).items,
    game: (await getValue('partie')) !== undefined,
  };
}

export function Home() {
  const { data, error } = useData('accueil', load);
  const daily = dailyQuestion(dayNumber(now(), new Date().getTimezoneOffset()));
  const lessons = data?.lessons;
  const started = [...(lessons?.values() ?? [])]
    .filter((p) => !p.completedAt && p.block > 0 && lessonById(p.id))
    .sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const next = started
    ? lessonById(started.id)
    : LESSONS.find((l) => !lessons?.get(l.id)?.completedAt);
  const dailyDone = data?.attempts.some((a) => a.mode === 'defi' && a.questionId === daily.id);
  const weak = data ? weakConcepts(data.attempts)[0] : undefined;
  const fresh = data && !data.attempts.length && !lessons?.size;
  const spot = useMemo(
    () => (daily.scenario ? resolveScenario(daily.scenario) : null),
    [daily.scenario],
  );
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
        <div className="accueil-suite">
          <section className="porte-forte">
            <h2>{next ? next.title : t('Entraînement adaptatif')}</h2>
            <p>
              {next
                ? next.summary
                : t(
                    'Toutes les leçons sont terminées. Place à la pratique, réglée sur votre niveau.',
                  )}
            </p>
            {next ? (
              <a className="bouton" href={href(resumePath(next.id, lessons?.get(next.id)))}>
                {started
                  ? t('Reprendre la leçon')
                  : fresh
                    ? t('Commencer la première leçon')
                    : t('Lire la leçon suivante')}
              </a>
            ) : (
              <a className="bouton" href={href('/exercices/entrainement')}>
                {t('S’entraîner')}
              </a>
            )}
          </section>
          <ul className="liste">
            {data?.due ? (
              <Row
                to="/exercices/revision"
                title={t('Révision')}
                text={plural(data.due, '{n} question à revoir', '{n} questions à revoir')}
              />
            ) : (
              <Row
                to="/exercices/entrainement"
                title={t('S’entraîner')}
                text={t('Des questions choisies selon votre niveau')}
              />
            )}
            {weak && (
              <Row
                to={drillPath({ concepts: [weak.concept] })}
                title={CONCEPT_LABELS[weak.concept]}
                text={t('Votre point faible actuel')}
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
        <section className="accueil-defi">
          <header>
            <div>
              <h2>
                <a className="lien-ligne" href={href('/exercices/defi')}>
                  {t('Défi du jour')}
                </a>
              </h2>
              <p>{dailyDone ? t('Fait aujourd’hui : {x}', { x: daily.title }) : daily.title}</p>
            </div>
            {/* Toute la carte mène au défi : ce mot redit l'action sans créer un second lien. */}
            <span className="bouton bouton-clair" aria-hidden="true">
              {dailyDone ? t('Revoir') : t('Répondre')}
            </span>
          </header>
          {spot && (
            <div aria-hidden="true">
              <PokerTable state={spot.state} hero={spot.scenario.hero} />
            </div>
          )}
        </section>
      </div>

      {data && data.attempts.length > 0 && (
        <section>
          <div className="section-tete">
            <h2>{t('Où vous en êtes')}</h2>
            <a href={href('/statistiques')}>{t('Voir les statistiques')}</a>
          </div>
          <dl className="donnees bandeau">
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
              <dt>{data.rating.count < PROVISIONAL_COUNT ? t('Cote provisoire') : t('Cote')}</dt>
              <dd>
                {num(data.rating.value)} ± {num(1.96 * data.rating.deviation)}
              </dd>
            </div>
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
                before={<Cards cards={h.setup.holes[h.hero] ?? [null, null]} size="s" />}
                detail={date(h.createdAt)}
              />
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}
