import { useEffect, useRef, useState } from 'react';
import {
  dropReview,
  dueReviews,
  getRating,
  recentAttempts,
  recordAttempt,
} from '../../storage/repo.ts';
import { nextQuestion, questionById, type Filters } from '../../training/bank.ts';
import type { Question } from '../../training/question.ts';
import { recapOf, SESSION_LENGTH, type Answered } from '../../training/session.ts';
import { conceptNeeds, type Mode } from '../../training/stats.ts';
import { now, randomRng } from '../clock.ts';
import { ErrorNote, Loading } from '../components/Page.tsx';
import { QuestionView } from '../components/QuestionView.tsx';
import { Recap } from '../components/Recap.tsx';
import { focusOnMount, useKeys } from '../hooks.ts';
import { num, plural, t } from '../i18n.ts';
import { href } from '../router.ts';

interface Props {
  mode: Mode;
  filters: Filters;
  /** Une seule question au lieu d'une série. */
  only?: Question;
  /** Questions à refaire, au lieu d'en choisir de nouvelles. */
  redo?: Question[];
  /** Ce qui suit le bilan quand on refait des questions venues d'ailleurs. */
  restart?: { label: string; run: () => void };
}

const RECENT = 400;

async function choose(
  mode: Mode,
  filters: Filters,
  previous: string | null,
): Promise<Question | null> {
  if (mode === 'revision') {
    for (const card of await dueReviews(now())) {
      const q = questionById(card.questionId);
      if (q) return q;
      // L'exercice a disparu du catalogue : sa fiche ne sert plus.
      await dropReview(card.questionId);
    }
    return null;
  }
  const attempts = await recentAttempts(RECENT);
  const rating = await getRating();
  return nextQuestion(
    filters,
    {
      rating: mode === 'adaptatif' ? rating.value : null,
      recent: [...(previous ? [previous] : []), ...attempts.slice(0, 40).map((a) => a.questionId)],
      weak: mode === 'adaptatif' ? conceptNeeds(attempts) : new Map(),
    },
    randomRng(),
  );
}

/** Enchaîne les questions d'une séance, enregistre chaque réponse, puis montre le bilan. */
export function Trainer({ mode, filters, only, redo, restart }: Props) {
  /** Questions ratées à refaire. undefined : la séance choisit ses questions. */
  const [queue, setQueue] = useState(redo);
  const [question, setQuestion] = useState<Question | null | undefined>(only ?? redo?.[0]);
  const [turn, setTurn] = useState(0);
  const [answers, setAnswers] = useState<Answered[]>([]);
  const [over, setOver] = useState(false);
  const [result, setResult] = useState<{ delta: number; rating: number; known: boolean } | null>(
    null,
  );
  const [error, setError] = useState('');
  const start = useRef({ mode, filters, given: only ?? redo?.[0] });

  useEffect(() => {
    const { mode: m, filters: f, given } = start.current;
    if (given) return;
    let alive = true;
    choose(m, f, null).then(
      (q) => alive && setQuestion(q),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, []);

  // Une révision s'arrête quand plus rien n'est dû : elle n'a pas de longueur fixée.
  const length = queue ? queue.length : mode === 'revision' ? null : SESSION_LENGTH;
  const show = (q: Question | null) => {
    setResult(null);
    setError('');
    setQuestion(q);
    setTurn((n) => n + 1);
  };
  const next = async () => {
    if (length !== null && answers.length >= length) setOver(true);
    else show(queue ? queue[answers.length] : await choose(mode, filters, question?.id ?? null));
  };
  const begin = async (list?: Question[]) => {
    setQueue(list);
    setAnswers([]);
    setOver(false);
    show(list ? list[0] : await choose(mode, filters, null));
  };
  const answer = async (choice: number, ms: number) => {
    if (!question) return;
    setAnswers((list) => [...list, { question, choice }]);
    try {
      const r = await recordAttempt(question, { choice, mode, ms, at: now() });
      setResult({ delta: r.after.value - r.before.value, rating: r.after.value, known: r.known });
    } catch (e) {
      setError(t("Votre réponse n'a pas pu être enregistrée. {e}", { e: (e as Error).message }));
    }
  };
  const canContinue = result !== null && !only && !over;
  useKeys((key, event) => {
    if (key !== 'Enter' || !canContinue) return;
    if (event.target instanceof HTMLElement && event.target.closest('a, button')) return;
    event.preventDefault();
    void next();
  });

  const { done, good, missed } = recapOf(answers);
  if (over)
    return (
      <>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Recap title={queue ? t('Erreurs refaites') : t('Séance terminée')} answers={answers}>
          {missed.length > 0 && (
            <button type="button" className="bouton" onClick={() => void begin(missed)}>
              {t('Refaire les erreurs')}
            </button>
          )}
          <button
            type="button"
            className={missed.length ? 'bouton bouton-clair' : 'bouton'}
            onClick={() => (restart ? restart.run() : void begin())}
          >
            {restart?.label ?? t('Nouvelle séance')}
          </button>
        </Recap>
      </>
    );
  if (error && !question) return <ErrorNote>{error}</ErrorNote>;
  if (question === undefined) return <Loading />;
  if (question === null)
    return mode === 'revision' ? (
      <div className="vide">
        <h2 tabIndex={-1} ref={done ? focusOnMount : undefined}>
          {done ? t('Révision terminée') : t('Rien à revoir pour le moment')}
        </h2>
        <p>
          {done
            ? plural(done, '{n} question revue.', '{n} questions revues.')
            : t('Une question ratée revient ici le lendemain.')}
        </p>
        <a className="bouton" href={href('/exercices/entrainement')}>
          {t("Commencer l'entraînement")}
        </a>
      </div>
    ) : (
      <div className="vide">
        <h2>{t('Aucun exercice ne correspond à ces critères')}</h2>
        <a className="bouton" href={href('/exercices')}>
          {t('Changer les critères')}
        </a>
      </div>
    );

  const last = length !== null && done >= length;
  return (
    <>
      {!only && (
        <p className="serie-score" role="status">
          {length !== null && (
            <span>
              {t('Question {i} sur {n}', {
                i: Math.min(length, done + ((result ?? error) ? 0 : 1)),
                n: length,
              })}
            </span>
          )}
          {done > 0 && (
            <span>
              {plural(good, '{n} bonne réponse', '{n} bonnes réponses')} {t('sur {done}', { done })}
              <span className="serie-suite"> {t('dans cette série')}</span>
            </span>
          )}
        </p>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      <QuestionView
        key={`${turn}-${question.id}`}
        question={question}
        takeFocus={turn > 0}
        onAnswer={(c, ms) => void answer(c, ms)}
        after={() => (
          <div className="actions">
            {!only && (
              <button
                type="button"
                className="bouton"
                disabled={!result && !error}
                onClick={() => void next()}
              >
                {last ? t('Voir le bilan') : t('Question suivante')}
              </button>
            )}
            {!only && !last && length !== null && (
              <button type="button" className="bouton bouton-clair" onClick={() => setOver(true)}>
                {t('Terminer la séance')}
              </button>
            )}
            {only && (
              <a className="bouton" href={href('/exercices/entrainement')}>
                {t("Continuer l'entraînement")}
              </a>
            )}
            {result && mode !== 'revision' && (
              <p className="nature">
                {result.known
                  ? t('Question déjà vue : votre cote ne change pas.')
                  : t('Cote {n} ({d})', {
                      n: num(result.rating),
                      d: `${result.delta >= 0 ? '+' : '−'}${num(Math.abs(result.delta))}`,
                    })}
              </p>
            )}
          </div>
        )}
      />
    </>
  );
}
