import { useEffect, useRef, useState } from 'react';
import type { Rng } from '../../domain/rng.ts';
import { addRush, allRushes, recordAttempt } from '../../storage/repo.ts';
import { bestRush } from '../../training/stats.ts';
import { NO_FILTERS, rushQuestion } from '../../training/bank.ts';
import { recapOf, type Answered } from '../../training/session.ts';
import type { Question } from '../../training/question.ts';
import { now, randomRng } from '../clock.ts';
import { NextDeal } from '../components/Deal.tsx';
import { ErrorNote } from '../components/Page.tsx';
import { QuestionView } from '../components/QuestionView.tsx';
import { Recap } from '../components/Recap.tsx';
import { useData } from '../hooks.ts';
import { date, plural, t } from '../i18n.ts';
import { Trainer } from './Trainer.tsx';

const DURATION = 180_000;
const MAX_MISTAKES = 3;

interface Run {
  endsAt: number;
  rng: Rng;
  question: Question;
  recent: string[];
  correct: number;
  mistakes: number;
  answers: Answered[];
}

export function Rush() {
  const [run, setRun] = useState<Run | null>(null);
  const [finished, setFinished] = useState<{
    correct: number;
    answers: Answered[];
    reason: string;
  } | null>(null);
  const [redo, setRedo] = useState<Question[]>();
  const [left, setLeft] = useState(DURATION);
  const [error, setError] = useState('');
  const history = useData('rushes', allRushes);
  const live = useRef<Run | null>(null);

  const stop = (r: Run, reason: string) => {
    if (!live.current) return;
    live.current = null;
    const answered = r.correct + r.mistakes;
    setFinished({ correct: r.correct, answers: r.answers, reason });
    setRun(null);
    if (answered)
      addRush({ at: now(), correct: r.correct, answered }).catch((e: Error) => setError(e.message));
  };
  const running = run !== null;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      const r = live.current;
      if (!r) return;
      const remaining = r.endsAt - now();
      setLeft(Math.max(0, remaining));
      if (remaining <= 0) stop(r, t('Temps écoulé'));
    }, 250);
    return () => clearInterval(timer);
  }, [running]);

  const update = (r: Run) => {
    live.current = r;
    setRun(r);
  };
  const start = () => {
    const rng = randomRng();
    setFinished(null);
    setRedo(undefined);
    setLeft(DURATION);
    update({
      endsAt: now() + DURATION,
      rng,
      question: rushQuestion(0, rng, []),
      recent: [],
      correct: 0,
      mistakes: 0,
      answers: [],
    });
  };
  const answer = (choice: number, ms: number) => {
    const r = live.current;
    if (!r) return;
    const good = r.question.choices[choice].verdict !== 'mistake';
    recordAttempt(r.question, { choice, mode: 'rush', ms, at: now() }).catch((e: Error) =>
      setError(e.message),
    );
    update({
      ...r,
      correct: r.correct + (good ? 1 : 0),
      mistakes: r.mistakes + (good ? 0 : 1),
      recent: [r.question.id, ...r.recent],
      answers: [...r.answers, { question: r.question, choice }],
    });
  };
  const next = () => {
    const r = live.current;
    if (!r) return;
    if (r.mistakes >= MAX_MISTAKES) stop(r, t('Trois erreurs'));
    else update({ ...r, question: rushQuestion(r.correct, r.rng, r.recent) });
  };

  if (redo)
    return (
      <Trainer
        mode="rush"
        filters={NO_FILTERS}
        redo={redo}
        restart={{ label: t('Retour au Rush'), run: () => setRedo(undefined) }}
      />
    );
  if (!run) {
    const best = bestRush(history.data ?? []);
    const missed = recapOf(finished?.answers ?? []).missed;
    const again = (
      <button type="button" className="bouton" onClick={start}>
        {finished ? t('Recommencer') : t('Démarrer le Rush')}
      </button>
    );
    return (
      <section>
        {!finished && <NextDeal />}
        {finished ? (
          <Recap title={finished.reason} answers={finished.answers} onlyMissed>
            {again}
            {missed.length > 0 && (
              <button type="button" className="bouton bouton-clair" onClick={() => setRedo(missed)}>
                {t('Refaire les erreurs')}
              </button>
            )}
            {finished.correct > 0 && finished.correct >= best && (
              <p>{t('C’est votre meilleur score.')}</p>
            )}
          </Recap>
        ) : (
          <p>
            {t(
              'Vous avez trois minutes. La difficulté monte toutes les trois bonnes réponses. La troisième erreur arrête la partie. Lire une correction ne met pas le temps en pause.',
            )}
          </p>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        {!finished && <p className="actions">{again}</p>}
        {!!history.data?.length && (
          <>
            <h2>{t('Vos derniers scores')}</h2>
            <ul className="liste etroit">
              {history.data
                .slice(-8)
                .reverse()
                .map((h) => (
                  <li key={h.id}>
                    {date(h.at)}
                    <span className="liste-detail">
                      {t('{a} sur {b}', { a: h.correct, b: h.answered })}
                    </span>
                  </li>
                ))}
            </ul>
          </>
        )}
      </section>
    );
  }
  const seconds = Math.ceil(left / 1000);
  return (
    <>
      <p className="rush-etat">
        <span role="timer">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
        </span>
        <span>{plural(run.correct, '{n} bonne réponse', '{n} bonnes réponses')}</span>
        <span>{t('Erreurs : {n} sur 3', { n: run.mistakes })}</span>
      </p>
      <QuestionView
        key={run.question.id}
        question={run.question}
        takeFocus
        onAnswer={answer}
        after={() => (
          <p className="actions">
            <button type="button" className="bouton" onClick={next}>
              {run.mistakes >= MAX_MISTAKES ? t('Voir le résultat') : t('Question suivante')}
            </button>
          </p>
        )}
      />
    </>
  );
}
