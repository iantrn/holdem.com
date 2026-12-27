import { Bookmark as BookmarkIcon, BookmarkCheck, Check as CheckIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { GLOSSARY } from '../../content/glossary.ts';
import type { LessonId } from '../../content/catalog.ts';
import { LESSON_SCENE } from '../../content/concepts.ts';
import { courseOf, COURSES, lessonById, LESSONS } from '../../content/lessons/index.ts';
import { lessonSteps, lessonText } from '../../content/steps.ts';
import { lessonTitle } from '../../content/titles.ts';
import type { Lesson } from '../../content/types.ts';
import {
  allLessonProgress,
  getLessonProgress,
  getValue,
  updateLesson,
} from '../../storage/repo.ts';
import type { DailySession } from '../../training/daily.ts';
import type { LessonProgress } from '../../storage/db.ts';
import { PASS_SCORE } from '../../training/lessons.ts';
import type { ScreenProps } from '../App.tsx';
import { now } from '../clock.ts';
import { Block } from '../components/Blocks.tsx';
import { Check } from '../components/Check.tsx';
import { Icon } from '../components/Icon.tsx';
import { ErrorNote, Page } from '../components/Page.tsx';
import { useData } from '../hooks.ts';
import { pct, plural, t } from '../i18n.ts';
import { href } from '../router.ts';
import { matchesText } from '../search.ts';
import { today } from '../daily.ts';
import { drillPath, lessonPath, resumePath } from '../paths.ts';
import '../styles/learn.css';

const back = { to: '/apprendre', label: t('Apprendre') };

export function Learn({ location }: ScreenProps) {
  const [, id, step] = location.segments;
  if (id === undefined) return <Hub />;
  if (id === 'glossaire') return <Glossary />;
  const lesson = lessonById(id);
  if (!lesson)
    return (
      <Page title={t('Leçon introuvable')} back={back}>
        <p>{t('Choisissez une leçon dans la liste.')}</p>
      </Page>
    );
  if (step === 'quiz') return <Quiz lesson={lesson} />;
  return <Reader lesson={lesson} step={Number(step ?? 1)} />;
}

type ProgressMap = Map<string, LessonProgress>;

function state(p: LessonProgress | undefined): string {
  if (!p || (!p.block && !p.completedAt)) return '';
  return p.completedAt ? t('Terminée') : t('En cours');
}

function LessonRow({ lesson, progress }: { lesson: Lesson; progress: ProgressMap }) {
  const p = progress.get(lesson.id);
  return (
    <li data-etat={p?.completedAt ? 'finie' : p?.block ? 'encours' : undefined}>
      <span className="lecon-marque" aria-hidden="true">
        {p?.completedAt && <Icon of={CheckIcon} />}
      </span>
      <div className="liste-texte">
        <h3>
          <a className="lien-ligne" href={href(resumePath(lesson.id, p))}>
            {lesson.title}
          </a>
        </h3>
        <p>{lesson.summary}</p>
      </div>
      <p className="liste-detail lecon-etat">
        {state(p) || t('{n} min', { n: lesson.minutes })}
        {p?.bookmarked && (
          <span>
            <Icon of={BookmarkCheck} size={16} />
            {t('Signet')}
          </span>
        )}
      </p>
    </li>
  );
}

function Hub() {
  const [text, setText] = useState('');
  const [onlyMarked, setOnlyMarked] = useState(false);
  const { data, error } = useData('lecons', allLessonProgress);
  const progress: ProgressMap = new Map((data ?? []).map((p) => [p.id, p]));
  const filtering = text.trim() !== '' || onlyMarked;
  const found = LESSONS.filter(
    (l) =>
      (!onlyMarked || progress.get(l.id)?.bookmarked) &&
      (!text.trim() || matchesText(lessonText(l), text)),
  );
  const terms = text.trim()
    ? GLOSSARY.filter((g) => matchesText([g.term, ...(g.also ?? [])].join(' '), text)).slice(0, 5)
    : [];
  const done = LESSONS.filter((l) => progress.get(l.id)?.completedAt).length;
  const current = [...progress.values()]
    .filter((p) => !p.completedAt && p.block > 0 && lessonById(p.id))
    .sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const next = current
    ? lessonById(current.id)
    : LESSONS.find((l) => !progress.get(l.id)?.completedAt);
  return (
    <Page
      title={t('Apprendre')}
      actions={
        <a className="bouton bouton-clair" href={href('/apprendre/glossaire')}>
          {t('Glossaire')}
        </a>
      }
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      {data && next && !filtering && (
        <section className="porte-forte">
          <span className="paquet" aria-hidden="true">
            {LESSONS.map((l) => (
              <span key={l.id} data-lue={!!progress.get(l.id)?.completedAt || undefined} />
            ))}
          </span>
          <h2>{next.title}</h2>
          <p>{next.summary}</p>
          <p>
            {done < 2
              ? t('{done} leçon terminée sur {total}', { done, total: LESSONS.length })
              : t('{done} leçons terminées sur {total}', { done, total: LESSONS.length })}
          </p>
          <a className="bouton" href={href(resumePath(next.id, progress.get(next.id)))}>
            {current ? t('Reprendre la leçon') : t('Commencer la leçon')}
          </a>
        </section>
      )}
      <div className="ligne-champs" role="search">
        <label>
          {t('Rechercher une leçon')}
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <label className="case">
          <input
            type="checkbox"
            checked={onlyMarked}
            onChange={(e) => setOnlyMarked(e.target.checked)}
          />
          {t('Signets seulement')}
        </label>
      </div>
      {filtering ? (
        <section>
          <div role="status">
            <h2>
              {found.length
                ? plural(found.length, '{n} leçon trouvée', '{n} leçons trouvées')
                : onlyMarked && !text.trim()
                  ? t('Aucun signet pour le moment')
                  : t('Aucune leçon trouvée')}
            </h2>
          </div>
          <ul className="liste lecons">
            {found.map((l) => (
              <LessonRow key={l.id} lesson={l} progress={progress} />
            ))}
          </ul>
          {terms.length > 0 && (
            <>
              <h2>{t('Dans le glossaire')}</h2>
              <Terms terms={terms} />
            </>
          )}
        </section>
      ) : (
        COURSES.map((c) => (
          <section key={c.id} className="parcours">
            <header>
              <h2>{c.title}</h2>
              <p>
                {t('{level}.', { level: c.level })} {c.summary}
              </p>
            </header>
            <ol className="liste lecons">
              {c.lessons.map((l) => (
                <LessonRow key={l.id} lesson={l} progress={progress} />
              ))}
            </ol>
          </section>
        ))
      )}
    </Page>
  );
}

function Terms({ terms }: { terms: typeof GLOSSARY }) {
  return (
    <dl className="glossaire">
      {terms.map((g) => (
        <div key={g.term}>
          <dt>
            {g.term}
            {g.also && <span> ({g.also.join(', ')})</span>}
          </dt>
          <dd>
            {g.text}{' '}
            {g.lesson && (
              <a href={href(lessonPath(g.lesson))}>
                {t('Leçon : {l}', { l: lessonTitle(g.lesson) })}
              </a>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Glossary() {
  const [text, setText] = useState('');
  const terms = GLOSSARY.filter(
    (g) => !text.trim() || matchesText([g.term, ...(g.also ?? []), g.text].join(' '), text),
  );
  return (
    <Page title={t('Glossaire')} back={back}>
      <div className="ligne-champs">
        <label>
          {t('Rechercher un terme, en français ou en anglais')}
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <p role="status" className="nature">
          {plural(terms.length, '{n} terme', '{n} termes')}
        </p>
      </div>
      <Terms terms={terms} />
    </Page>
  );
}

function Bookmark({ id, on }: { id: string; on: boolean }) {
  return (
    <button
      type="button"
      className="bouton bouton-clair"
      aria-pressed={on}
      onClick={() => void updateLesson(id, now(), (p) => ({ bookmarked: !p.bookmarked }))}
    >
      <Icon of={on ? BookmarkCheck : BookmarkIcon} />
      {on ? t('Retirer le signet') : t('Ajouter un signet')}
    </button>
  );
}

function Steps({ lesson, current }: { lesson: Lesson; current: number | 'quiz' }) {
  const steps = lessonSteps(lesson);
  return (
    <nav className="etapes" aria-label={t('Parties de la leçon')}>
      <ol>
        {steps.map((s, i) => (
          <li key={i}>
            <a
              href={href(lessonPath(lesson.id, i + 1))}
              aria-current={current === i + 1 ? 'step' : undefined}
            >
              {s.title}
            </a>
          </li>
        ))}
        <li>
          <a
            href={href(lessonPath(lesson.id, 'quiz'))}
            aria-current={current === 'quiz' ? 'step' : undefined}
          >
            {t('Quiz')}
          </a>
        </li>
      </ol>
    </nav>
  );
}

function Reader({ lesson, step }: { lesson: Lesson; step: number }) {
  const steps = lessonSteps(lesson);
  const index = Number.isInteger(step) ? Math.min(Math.max(step, 1), steps.length) : 1;
  const part = steps[index - 1];
  const progress = useData(`lecon-${lesson.id}`, () => getLessonProgress(lesson.id));
  const all = useData('lecons', allLessonProgress);
  const [error, setError] = useState('');
  useEffect(() => {
    updateLesson(lesson.id, now(), (p) => ({ block: Math.max(p.block, index) })).catch((e: Error) =>
      setError(t("Votre progression n'a pas pu être enregistrée. {e}", { e: e.message })),
    );
  }, [lesson.id, index]);
  const missing = all.data
    ? lesson.requires.filter((r) => !all.data!.some((p) => p.id === r && p.completedAt))
    : [];
  return (
    <Page
      title={lesson.title}
      intro={lesson.summary}
      back={back}
      actions={<Bookmark id={lesson.id} on={progress.data?.bookmarked ?? false} />}
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="lecteur">
        <Steps lesson={lesson} current={index} />
        <article className="lecture">
          {index === 1 && missing.length > 0 && (
            <p className="nature">
              {t('Mieux vaut avoir lu avant :')}{' '}
              {missing.map((r, i) => (
                <span key={r}>
                  {i > 0 && ', '}
                  <a href={href(lessonPath(r))}>{lessonTitle(r)}</a>
                </span>
              ))}
            </p>
          )}
          {part.title !== lesson.title && <h2>{part.title}</h2>}
          {part.blocks.map((b, i) => (
            <Block key={i} block={b} />
          ))}
          <div className="actions lecture-suite">
            {index > 1 && (
              <a className="bouton bouton-clair" href={href(lessonPath(lesson.id, index - 1))}>
                {t('Partie précédente')}
              </a>
            )}
            {index < steps.length ? (
              <a className="bouton" href={href(lessonPath(lesson.id, index + 1))}>
                {t('Suite : {titre}', { titre: steps[index].title })}
              </a>
            ) : (
              <a className="bouton" href={href(lessonPath(lesson.id, 'quiz'))}>
                {t('Passer au quiz')}
              </a>
            )}
          </div>
        </article>
      </div>
    </Page>
  );
}

function Quiz({ lesson }: { lesson: Lesson }) {
  const [round, setRound] = useState(0);
  const [answers, setAnswers] = useState<Record<number, boolean>>({});
  const [error, setError] = useState('');
  const progress = useData(`lecon-${lesson.id}`, () => getLessonProgress(lesson.id));
  const session = useData('seance', () => getValue<DailySession>('seance')).data;
  /** La séance du jour a envoyé ici, et attend la suite. */
  const inSession =
    session?.day === today() &&
    session.steps.some(
      (s, i) => s.type === 'lecon' && s.id === lesson.id && i >= session.results.length,
    );
  const total = lesson.quiz.length;
  const answered = Object.keys(answers).length;
  const good = Object.values(answers).filter(Boolean).length;
  const passed = good / total >= PASS_SCORE;
  const course = courseOf(lesson.id)!;
  const scene = LESSON_SCENE[lesson.id as LessonId];
  const next = LESSONS[LESSONS.indexOf(lesson) + 1] as Lesson | undefined;

  const answer = (i: number, correct: boolean) => {
    const all = { ...answers, [i]: correct };
    setAnswers(all);
    if (Object.keys(all).length < total) return;
    const score = Object.values(all).filter(Boolean).length / total;
    const at = now();
    updateLesson(lesson.id, at, (p) => ({
      block: Math.max(p.block, lessonSteps(lesson).length),
      bestScore: Math.max(p.bestScore ?? 0, score),
      completedAt: p.completedAt ?? (score >= PASS_SCORE ? at : null),
    })).catch((e: Error) =>
      setError(t("Votre progression n'a pas pu être enregistrée. {e}", { e: e.message })),
    );
  };
  return (
    <Page
      title={t('Quiz : {titre}', { titre: lesson.title })}
      back={back}
      intro={t('{n} questions. La leçon est terminée à partir de {p} de bonnes réponses.', {
        n: total,
        p: pct(PASS_SCORE, 0),
      })}
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="lecteur">
        <Steps lesson={lesson} current="quiz" />
        <div className="lecture">
          {progress.data?.bestScore != null && answered === 0 && (
            <p className="nature">
              {t('Meilleur résultat jusqu’ici : {p}', { p: pct(progress.data.bestScore, 0) })}
            </p>
          )}
          <h2 className="sr-only">{t('Questions')}</h2>
          {lesson.quiz.map((q, i) => (
            <Check
              key={`${round}-${i}`}
              question={q}
              number={`${i + 1}.`}
              onAnswer={(ok) => answer(i, ok)}
            />
          ))}
          {answered === total && (
            <section className="correction" data-verdict={passed ? 'best' : 'mistake'}>
              <div role="status">
                <h2>
                  {passed ? t('Leçon terminée') : t('Encore un effort')}
                  {'\u00a0:'} {good}/{total}
                </h2>
              </div>
              <p>
                {passed
                  ? t('Mettez-la en pratique tout de suite, c’est là qu’elle s’ancre.')
                  : t('Relisez les parties concernées, puis recommencez le quiz.')}
              </p>
              <div className="actions">
                {passed && inSession && (
                  <a className="bouton" href={href('/seance')}>
                    {t('Continuer la séance du jour')}
                  </a>
                )}
                {passed && lesson.concepts.length > 0 && (
                  <a
                    className={inSession ? 'bouton bouton-clair' : 'bouton'}
                    href={href(drillPath({ concepts: lesson.concepts }))}
                  >
                    {t('S’exercer sur ce thème')}
                  </a>
                )}
                {passed && scene && (
                  <a className="bouton bouton-clair" href={href(`/puzzles/theme/${scene}`)}>
                    {t('S’exercer en puzzle')}
                  </a>
                )}
                {passed && next && (
                  <a className="bouton bouton-clair" href={href(lessonPath(next.id))}>
                    {t('Leçon suivante : {titre}', { titre: next.title })}
                  </a>
                )}
                {!passed && (
                  <a className="bouton" href={href(lessonPath(lesson.id))}>
                    {t('Relire la leçon')}
                  </a>
                )}
                <button
                  type="button"
                  className="bouton bouton-clair"
                  onClick={() => {
                    setAnswers({});
                    setRound((r) => r + 1);
                  }}
                >
                  {t('Refaire le quiz')}
                </button>
              </div>
              <p className="nature">{t('Parcours : {titre}', { titre: course.title })}</p>
            </section>
          )}
        </div>
      </div>
    </Page>
  );
}
