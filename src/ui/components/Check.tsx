import { useEffect, useId, useRef, useState } from 'react';
import type { QuizQuestion } from '../../content/types.ts';
import { t } from '../i18n.ts';
import { Cards } from './Card.tsx';
import { Rich } from './Page.tsx';
import { VerdictMark } from './Verdict.tsx';

/** Question à choix unique d'une leçon, avec correction immédiate. */
export function Check({
  question,
  number,
  onAnswer,
}: {
  question: QuizQuestion;
  number?: string;
  onAnswer?: (correct: boolean) => void;
}) {
  const [choice, setChoice] = useState<number | null>(null);
  const id = useId();
  const feedback = useRef<HTMLParagraphElement>(null);
  const done = choice !== null;
  useEffect(() => {
    if (done) feedback.current?.focus();
  }, [done]);
  return (
    <section className="controle" aria-labelledby={id}>
      <h3 id={id}>
        {number && <span className="controle-numero">{number} </span>}
        <Rich text={question.prompt} />
      </h3>
      {(question.hole || question.board) && (
        <div className="question-cartes">
          {question.hole && (
            <figure>
              <Cards cards={question.hole} held />
              <figcaption>{t('Vos cartes')}</figcaption>
            </figure>
          )}
          {question.board && (
            <figure>
              <Cards cards={question.board} />
              <figcaption>{t('Tableau')}</figcaption>
            </figure>
          )}
        </div>
      )}
      <ul className="choix">
        {question.choices.map((c, i) => (
          <li
            key={c}
            data-verdict={done ? (i === question.answer ? 'best' : 'mistake') : undefined}
            data-choisi={choice === i || undefined}
          >
            <button
              type="button"
              disabled={done}
              onClick={() => {
                setChoice(i);
                onAnswer?.(i === question.answer);
              }}
            >
              <span>
                <Rich text={c} plain />
              </span>
              {done && i === question.answer && (
                <span className="choix-verdict">
                  <VerdictMark verdict="best" label={t('Bonne réponse')} />
                </span>
              )}
              {choice === i && i !== question.answer && (
                <span className="choix-verdict">
                  <VerdictMark verdict="mistake" label={t('Votre réponse')} />
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {done && (
        <p
          className="controle-retour"
          ref={feedback}
          tabIndex={-1}
          data-verdict={choice === question.answer ? 'best' : 'mistake'}
        >
          <strong>{choice === question.answer ? t('Exact.') : t('Pas tout à fait.')}</strong>{' '}
          <Rich text={question.why} />
        </p>
      )}
    </section>
  );
}
