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
import { ErrorNote, Page } from '../components/Page.tsx';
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
  return (
    <Page
      title={fresh ? t('Bienvenue') : t('Bonjour')}
      intro={
        fresh
          ? t(
              'Apprendre et pratiquer le Texas Hold’em No-Limit, seul, à votre rythme. Tout reste sur cet appareil.',
            )
          : undefined
      }
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      <ul className="portes">
        <li className="porte porte-forte">
          <h2>
            {next ? (
              <a href={href(resumePath(next.id, lessons?.get(next.id)))}>
                {started
                  ? t('Reprendre : {x}', { x: next.title })
                  : fresh
                    ? t('Commencer : {x}', { x: next.title })
                    : t('Leçon suivante : {x}', { x: next.title })}
              </a>
            ) : (
              <a href={href('/exercices/entrainement')}>{t('Entraînement adaptatif')}</a>
            )}
          </h2>
          <p>
            {next
              ? next.summary
              : t(
                  'Toutes les leçons sont terminées. Place à la pratique, réglée sur votre niveau.',
                )}
          </p>
        </li>
        <li className="porte">
          <h2>
            <a href={href('/exercices/defi')}>{t('Défi du jour')}</a>
          </h2>
          <p>{dailyDone ? t('Fait aujourd’hui : {x}', { x: daily.title }) : daily.title}</p>
        </li>
        <li className="porte">
          <h2>
            {data?.due ? (
              <a href={href('/exercices/revision')}>{t('Révision')}</a>
            ) : (
              <a href={href('/exercices/entrainement')}>{t('S’entraîner')}</a>
            )}
          </h2>
          <p>
            {data?.due
              ? plural(data.due, '{n} question à revoir', '{n} questions à revoir')
              : t('Des questions choisies selon votre niveau.')}
          </p>
        </li>
        <li className="porte">
          <h2>
            <a href={href('/jouer')}>{data?.game ? t('Reprendre la main') : t('Jouer')}</a>
          </h2>
          <p>
            {data?.game
              ? t('Votre main contre les bots vous attend.')
              : t('Une main complète contre des bots.')}
          </p>
        </li>
      </ul>

      {data && data.attempts.length > 0 && (
        <section>
          <h2>{t('Où vous en êtes')}</h2>
          <dl className="donnees">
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
          <p>
            {weak && (
              <>
                {t('Votre point faible actuel :')}{' '}
                <a href={href(drillPath({ concepts: [weak.concept] }))}>
                  {CONCEPT_LABELS[weak.concept]}
                </a>
                {'. '}
              </>
            )}
            <a href={href('/statistiques')}>{t('Voir les statistiques')}</a>
          </p>
        </section>
      )}
      {!!data?.hands.length && (
        <section>
          <h2>{t('Dernières mains')}</h2>
          <ul className="liens">
            {data.hands.map((h) => (
              <li key={h.id}>
                <a href={href(`/analyser/main/${h.id}`)}>{h.title || t('Main sans titre')}</a>,{' '}
                {date(h.createdAt)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}
