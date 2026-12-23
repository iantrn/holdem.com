import type { ReactNode } from 'react';
import { recapOf, verdictOf, type Answered } from '../../training/session.ts';
import { focusOnMount } from '../hooks.ts';
import { nbsp, plural, t } from '../i18n.ts';
import { ToWork } from './Decisions.tsx';
import { QuestionBoard, QuestionHand } from './Hand.tsx';
import { VerdictMark } from './Verdict.tsx';

/** Au-delà, la liste ne dit plus par où commencer. */
const MAX_THEMES = 3;

/** Bilan d'une séance : score, puis chaque question avec la réponse donnée. */
export function Recap({
  title,
  answers,
  onlyMissed,
  children,
}: {
  title: string;
  answers: readonly Answered[];
  /** Ne lister que les questions ratées. */
  onlyMissed?: boolean;
  /** Boutons de suite. */
  children: ReactNode;
}) {
  const { done, good, toWork } = recapOf(answers);
  const shown = onlyMissed ? answers.filter((a) => verdictOf(a) === 'mistake') : answers;
  return (
    <section className="recapitulatif">
      <div role="status">
        <h2 tabIndex={-1} ref={focusOnMount}>
          {title}
        </h2>
        <p>
          {plural(good, '{n} bonne réponse', '{n} bonnes réponses')}{' '}
          {plural(done, 'sur {n} question.', 'sur {n} questions.')}
        </p>
      </div>
      <ToWork concepts={toWork.slice(0, MAX_THEMES)} />
      <div className="actions">{children}</div>
      {shown.length > 0 && (
        <>
          <h3>{onlyMissed ? t('Questions ratées') : t('Vos réponses')}</h3>
          <ol className="liste">
            {shown.map((a, i) => (
              <RecapRow key={i} {...a} />
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

function RecapRow({ question, choice }: Answered) {
  const verdict = question.choices[choice].verdict;
  const best = question.choices.find((c) => c.verdict === 'best')!;
  const facts = question.facts.map(([label, value]) => `${label}\u00a0: ${value}`).join(', ');
  return (
    <li data-verdict={verdict}>
      <QuestionHand question={question} />
      <div className="liste-texte">
        <strong>{nbsp(question.title)}</strong>
        <QuestionBoard question={question} />
        {facts && <p>{nbsp(facts)}</p>}
        <p>{t('Votre réponse : {x}', { x: question.choices[choice].label })}</p>
        {verdict !== 'best' && <p>{t('Recommandé : {x}', { x: best.label })}</p>}
      </div>
      <span className="liste-detail">
        <VerdictMark verdict={verdict} />
      </span>
    </li>
  );
}
