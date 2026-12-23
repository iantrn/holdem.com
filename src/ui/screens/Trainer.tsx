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
import { conceptNeeds, type Mode } from '../../training/stats.ts';
import { now, randomRng } from '../clock.ts';
import { ErrorNote, Loading } from '../components/Page.tsx';
import { QuestionView } from '../components/QuestionView.tsx';
import { focusOnMount, useKeys } from '../hooks.ts';
import { num, plural, t } from '../i18n.ts';
import { href } from '../router.ts';

interface Props {
  mode: Mode;
  filters: Filters;
  /** Une seule question au lieu d'une série. */
  only?: Question;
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

/** Enchaîne les questions d'une série et enregistre chaque réponse. */
export function Trainer({ mode, filters, only }: Props) {
  const [question, setQuestion] = useState<Question | null | undefined>(only);
  const [turn, setTurn] = useState(0);
  const [score, setScore] = useState({ done: 0, good: 0 });
  const [result, setResult] = useState<{ delta: number; rating: number; known: boolean } | null>(
    null,
  );
  const [error, setError] = useState('');
  const start = useRef({ mode, filters, only });

  useEffect(() => {
    const { mode: m, filters: f, only: o } = start.current;
    if (o) return;
    let alive = true;
    choose(m, f, null).then(
      (q) => alive && setQuestion(q),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, []);

  const next = async () => {
    const q = await choose(mode, filters, question?.id ?? null);
    setResult(null);
    setQuestion(q);
    setTurn((n) => n + 1);
  };
  const answer = async (choice: number, ms: number) => {
    if (!question) return;
    const good = question.choices[choice].verdict !== 'mistake';
    setScore((s) => ({ done: s.done + 1, good: s.good + (good ? 1 : 0) }));
    try {
      const r = await recordAttempt(question, { choice, mode, ms, at: now() });
      setResult({ delta: r.after.value - r.before.value, rating: r.after.value, known: r.known });
    } catch (e) {
      setError(t("Votre réponse n'a pas pu être enregistrée. {e}", { e: (e as Error).message }));
    }
  };
  const canContinue = result !== null && !only;
  useKeys((key, event) => {
    if (key !== 'Enter' || !canContinue) return;
    if (event.target instanceof HTMLElement && event.target.closest('a, button')) return;
    event.preventDefault();
    void next();
  });

  if (error && !question) return <ErrorNote>{error}</ErrorNote>;
  if (question === undefined) return <Loading />;
  if (question === null)
    return mode === 'revision' ? (
      <div className="vide">
        <h2 tabIndex={-1} ref={score.done ? focusOnMount : undefined}>
          {score.done ? t('Révision terminée') : t('Rien à revoir pour le moment')}
        </h2>
        <p>
          {score.done
            ? plural(score.done, '{n} question revue.', '{n} questions revues.')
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

  return (
    <>
      {score.done > 0 && !only && (
        <p className="serie-score" role="status">
          {t('{good} bonnes réponses sur {done} dans cette série', score)}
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
                {t('Question suivante')}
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
