import { lazy, Suspense, useEffect, useState } from 'react';
import { CONCEPT_LESSON, SCENE_LESSON } from '../../content/concepts.ts';
import { lessonById } from '../../content/lessons/index.ts';
import { SCENE_TEXTS } from '../../content/puzzles.ts';
import type { Verdict } from '../../domain/scenario.ts';
import { recordAttempt, setValue } from '../../storage/repo.ts';
import { questionById } from '../../training/bank.ts';
import type { DailySession, Step, StepResult } from '../../training/daily.ts';
import { worst } from '../../training/puzzles.ts';
import { now } from '../clock.ts';
import { ErrorNote, LoadError, Loading, Page } from '../components/Page.tsx';
import { QuestionView } from '../components/QuestionView.tsx';
import { VerdictMark } from '../components/Verdict.tsx';
import { loadDaily } from '../daily.ts';
import { focusOnMount, useAsync, useKeys } from '../hooks.ts';
import { date, num, plural, t } from '../i18n.ts';
import { lessonPath } from '../paths.ts';
import { href } from '../router.ts';

/** Le module des puzzles pèse lourd : il ne se charge que pour une séance qui en contient. */
const PuzzleItem = lazy(() =>
  import('./daily/PuzzleItem.tsx').then((m) => ({ default: m.PuzzleItem })),
);

/** La séance du jour : ses étapes l'une après l'autre, puis son bilan. */
export function Daily() {
  // Lue une fois : la réponse en cours ne doit pas faire avancer l'écran.
  const { data, error } = useAsync('seance', loadDaily);
  return (
    <Page title={t('Séance du jour')} back={{ to: '/', label: t('Accueil') }}>
      {error ? <LoadError detail={error} /> : data ? <Run initial={data} /> : <Loading />}
    </Page>
  );
}

function Run({ initial }: { initial: DailySession }) {
  const [session, setSession] = useState(initial);
  const [at, setAt] = useState(initial.results.length);
  const [error, setError] = useState('');
  const { day, steps, results } = session;
  const step = steps[at] as Step | undefined;
  const answered = results.length > at;

  const put = (r: StepResult | null) => {
    const next = { ...session, results: [...results.slice(0, at), r] };
    setSession(next);
    setValue('seance', next).catch((e: Error) =>
      setError(t('La séance n’a pas pu être enregistrée. {e}', { e: e.message })),
    );
  };
  const advance = () => setAt(at + 1);
  const skip = () => {
    put(null);
    advance();
  };
  // Le puzzle qui suit se prépare pendant que le joueur réfléchit.
  useEffect(() => {
    const ahead = steps.findIndex((s, i) => i >= at && i <= at + 2 && s.type === 'puzzle');
    const item = steps[ahead] as Step | undefined;
    if (item?.type !== 'puzzle') return;
    import('../daily-puzzles.ts').then((m) => m.drawStep(day, ahead, item)).catch(() => undefined);
  }, [at, day, steps]);

  if (!step) return <Summary session={session} />;
  const last = at + 1 === steps.length;
  const go = last ? t('Voir le bilan') : t('Étape suivante');
  return (
    <>
      <p className="serie-score" role="status">
        <span>{t('Étape {i} sur {n}', { i: at + 1, n: steps.length })}</span>
        <span>{reasonOf(step)}</span>
      </p>
      {error && <ErrorNote>{error}</ErrorNote>}
      {step.type === 'lecon' ? (
        <Lesson
          id={step.id}
          skip={skip}
          // La séance doit exister pour que la leçon y ramène.
          open={() => setValue('seance', session)}
        />
      ) : step.type === 'question' ? (
        <Question
          key={at}
          item={step}
          takeFocus={at > initial.results.length}
          onAnswer={put}
          skip={skip}
          next={{ label: go, run: advance }}
        />
      ) : (
        <Suspense fallback={<Loading />}>
          <PuzzleItem
            key={at}
            day={day}
            at={at}
            item={step}
            // Un puzzle à plusieurs décisions vaut ce que vaut la plus faible.
            onAnswer={(v: Verdict) =>
              put({ verdict: worst([...(answered ? [results[at]?.verdict ?? v] : []), v]) })
            }
            next={{ label: go, run: advance }}
            skip={skip}
          />
        </Suspense>
      )}
    </>
  );
}

function reasonOf(step: Step): string {
  if (step.type === 'lecon') return t('Leçon');
  switch (step.mode) {
    case 'revision':
      return t('Révision : question ratée il y a quelque temps');
    case 'erreurs':
      return t('Puzzle raté, à refaire. Hors cote.');
    case 'theme':
    case 'faiblesses':
      return t('Un de vos points faibles');
    case 'defi':
      return t('Défi du jour');
    case 'jour':
      return t('Puzzle du jour. Hors cote.');
    case 'adaptatif':
      return t('Question à votre niveau');
    case 'classique':
      return t('Puzzle');
  }
}

function Lesson({ id, open, skip }: { id: string; open: () => Promise<void>; skip: () => void }) {
  const lesson = lessonById(id)!;
  return (
    <section className="porte-forte">
      <h2>{lesson.title}</h2>
      <p>
        {lesson.summary} {t('{n} min', { n: lesson.minutes })}
      </p>
      <div className="actions">
        <a className="bouton" href={href(lessonPath(id))} onClick={() => void open()}>
          {t('Lire la leçon')}
        </a>
        <button type="button" className="bouton bouton-clair" onClick={skip}>
          {t('Passer aux questions')}
        </button>
      </div>
    </section>
  );
}

function Question({
  item,
  takeFocus,
  onAnswer,
  next,
  skip,
}: {
  item: Extract<Step, { type: 'question' }>;
  takeFocus: boolean;
  onAnswer: (r: StepResult) => void;
  next: { label: string; run: () => void };
  skip: () => void;
}) {
  const [question] = useState(() => questionById(item.id));
  const [line, setLine] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  useKeys((key, event) => {
    if (key !== 'Enter' || !done) return;
    if (event.target instanceof HTMLElement && event.target.closest('a, button')) return;
    event.preventDefault();
    next.run();
  });
  if (!question)
    return (
      <>
        <p>{t("Cet exercice n'existe plus.")}</p>
        <div className="actions">
          <button type="button" className="bouton" onClick={skip}>
            {t('Passer cette étape')}
          </button>
        </div>
      </>
    );
  const answer = async (choice: number, ms: number) => {
    const { verdict } = question.choices[choice];
    try {
      const r = await recordAttempt(question, { choice, mode: item.mode, ms, at: now() });
      onAnswer({ verdict, ...(r.review ? { due: r.review.due } : {}) });
      const change = Math.round(r.after.value - r.before.value);
      if (item.mode !== 'revision')
        setLine(
          r.known
            ? t('Question déjà vue : votre cote ne change pas.')
            : t('Cote {n} ({d})', {
                n: num(r.after.value),
                d: `${change >= 0 ? '+' : '−'}${num(Math.abs(change))}`,
              }),
        );
    } catch (e) {
      onAnswer({ verdict });
      setError(t("Votre réponse n'a pas pu être enregistrée. {e}", { e: (e as Error).message }));
    }
    setDone(true);
  };
  return (
    <QuestionView
      question={question}
      takeFocus={takeFocus}
      onAnswer={(c, ms) => void answer(c, ms)}
      after={() => (
        <>
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="actions">
            <button type="button" className="bouton" disabled={!done} onClick={next.run}>
              {next.label}
            </button>
            {line && <p className="nature">{line}</p>}
          </div>
        </>
      )}
    />
  );
}

interface Line {
  title: string;
  /** Leçons à relire si l'étape est ratée. */
  lessons: readonly string[];
  to: string | null;
}
function lineOf(step: Step): Line {
  if (step.type === 'lecon')
    return { title: lessonById(step.id)?.title ?? '', lessons: [], to: lessonPath(step.id) };
  if (step.type === 'question') {
    const q = questionById(step.id);
    return {
      title: q?.title ?? t('Exercice'),
      lessons: q?.concepts.map((c) => CONCEPT_LESSON[c]) ?? [],
      to: `/exercices/question/${step.id}`,
    };
  }
  if (step.mode === 'jour') return { title: t('Puzzle du jour'), lessons: [], to: '/puzzles/jour' };
  return {
    title: SCENE_TEXTS[step.scene].name,
    lessons: [SCENE_LESSON[step.scene]],
    to: step.mode === 'erreurs' ? `/puzzles/revoir/${step.scene}/${step.seed}` : null,
  };
}

/** Au-delà, la liste ne dit plus par où commencer. */
const MAX_LESSONS = 3;

/** Ce qui est réussi, ce qui reviendra et quand, et la leçon des thèmes ratés. */
function Summary({ session: { steps, results } }: { session: DailySession }) {
  const lines = steps.map((step, i) => ({ step, result: results[i], ...lineOf(step) }));
  const graded = lines.filter((l) => l.step.type !== 'lecon' && l.result);
  const missed = graded.filter((l) => l.result!.verdict === 'mistake');
  const good = graded.length - missed.length;
  const again = lines.filter((l) => backText(l.step, l.result)).length;
  const lessons = [...new Set(missed.flatMap((l) => l.lessons))].slice(0, MAX_LESSONS);
  return (
    <section className="recapitulatif">
      <div role="status">
        <h2 tabIndex={-1} ref={focusOnMount}>
          {t('Séance terminée')}
        </h2>
        <p>
          {plural(good, '{n} étape réussie', '{n} étapes réussies')}{' '}
          {t('sur {n}.', { n: graded.length })}{' '}
          {again > 0
            ? plural(again, '{n} reviendra.', '{n} reviendront.')
            : t('Rien à revoir de cette séance.')}
        </p>
      </div>
      {lessons.length > 0 && (
        <p>
          {t('À relire :')}{' '}
          {lessons.map((id, i) => (
            <span key={id}>
              {i > 0 && ', '}
              <a href={href(lessonPath(id))}>{lessonById(id)!.title}</a>
            </span>
          ))}
        </p>
      )}
      <div className="actions">
        <a className="bouton" href={href('/')}>
          {t('Revenir à l’accueil')}
        </a>
      </div>
      <h3>{t('Vos étapes')}</h3>
      <ol className="liste">
        {lines.map(({ step, result, title, to }, i) => (
          <li key={i} data-verdict={result?.verdict}>
            <div className="liste-texte">
              {to ? (
                <a className="lien-ligne" href={href(to)}>
                  {title}
                </a>
              ) : (
                <strong>{title}</strong>
              )}
              <p>{backText(step, result) || reasonOf(step)}</p>
            </div>
            <span className="liste-detail">
              {!result ? (
                t('Passée')
              ) : step.type === 'lecon' ? (
                t('Lue')
              ) : (
                <VerdictMark verdict={result.verdict} />
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Quand l'étape reviendra, si elle revient. */
function backText(step: Step, result: StepResult | null | undefined): string {
  if (!result) return '';
  if (step.type === 'question' && result.due !== undefined)
    return t('Revient le {d}', { d: date(result.due) });
  if (step.type === 'puzzle' && result.verdict === 'mistake')
    return t('Revient dans une prochaine séance');
  return '';
}
