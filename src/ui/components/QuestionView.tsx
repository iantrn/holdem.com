import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { lessonTitle } from '../../content/titles.ts';
import { visibleBoard } from '../../domain/hand.ts';
import { resolveScenario } from '../../domain/scenario.ts';
import type { Question } from '../../training/question.ts';
import { compute } from '../compute.ts';
import { focusOnMount, useAsync, useKeys } from '../hooks.ts';
import { bb, pct, t } from '../i18n.ts';
import { BASIS_LABELS, CONCEPT_LABELS } from '../labels.ts';
import { href } from '../router.ts';
import { Cards } from './Card.tsx';
import { Deal } from './Deal.tsx';
import { ActionLog, PokerTable } from './PokerTable.tsx';
import { Sigles } from './Sigle.tsx';
import { VerdictMark } from './Verdict.tsx';

interface Props {
  question: Question;
  /** Appelé une fois, à la réponse. */
  onAnswer: (choice: number, ms: number) => void;
  /** Contenu ajouté sous la correction : bouton suivant, cote… */
  after: (choice: number) => ReactNode;
  /** Vrai quand cette question en remplace une autre : le focus suit. */
  takeFocus?: boolean;
}

const TITLES = { best: t('Bien joué'), ok: t('Ça se défend'), mistake: t('À revoir') };

/** Un exercice : contexte, choix, puis correction. Monter avec `key={question.id}`. */
export function QuestionView({ question, onAnswer, after, takeFocus }: Props) {
  const [choice, setChoice] = useState<number | null>(null);
  const shownAt = useRef(0);
  const verdictRef = useRef<HTMLHeadingElement>(null);
  const spot = useMemo(
    () => (question.scenario ? resolveScenario(question.scenario) : null),
    [question],
  );

  useEffect(() => {
    shownAt.current = performance.now();
  }, []);
  useEffect(() => {
    if (choice !== null) verdictRef.current?.focus();
  }, [choice]);

  const answer = (i: number) => {
    if (choice !== null || !question.choices[i]) return;
    setChoice(i);
    onAnswer(i, performance.now() - shownAt.current);
  };
  useKeys((key) => {
    if (/^[1-9]$/.test(key)) answer(Number(key) - 1);
  });

  const cards = !spot && (question.hole || question.board);
  // La donne, reprise au-dessus de la correction quand la table est sortie de l'écran.
  const deal = spot
    ? {
        hole: spot.scenario.setup.holes[spot.scenario.hero],
        board: visibleBoard(spot.state),
        notes: [`${t('Pot')} ${bb(spot.pot)}`],
      }
    : { hole: question.hole, board: question.board ?? [] };
  const chosen = choice === null ? null : question.choices[choice];
  return (
    <article className={spot || cards ? 'question' : 'question question-seule'}>
      <header className="question-tete">
        <h2 tabIndex={-1} ref={takeFocus ? focusOnMount : undefined}>
          {question.title}
        </h2>
        <p className="etiquettes">
          {question.concepts.map((c) => (
            <span key={c} className="etiquette">
              {CONCEPT_LABELS[c]}
            </span>
          ))}
          <span className="etiquette etiquette-niveau">
            {t('Niveau {n} sur 5', { n: question.difficulty })}
          </span>
        </p>
      </header>

      {spot && (
        <div className="question-spot">
          <PokerTable state={spot.state} hero={spot.scenario.hero} />
          <ActionLog state={spot.state} hero={spot.scenario.hero} />
        </div>
      )}
      {cards && (
        <div className="question-cartes question-cartes-seules">
          {question.hole && (
            <figure>
              <Cards cards={question.hole} size="l" held />
              <figcaption>{t('Vos cartes')}</figcaption>
            </figure>
          )}
          {question.board && (
            <figure>
              <Cards cards={question.board} size="l" />
              <figcaption>{t('Tableau')}</figcaption>
            </figure>
          )}
          {question.rival && (
            <figure>
              <Cards cards={question.rival} size="l" />
              <figcaption>{t('Adversaire')}</figcaption>
            </figure>
          )}
        </div>
      )}

      <div className="question-reponse">
        <p className="question-enonce">
          <Sigles text={question.prompt} />
        </p>
        {(question.facts.length > 0 || spot) && (
          <dl className="donnees">
            {question.facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <Sigles text={value} />
                </dd>
              </div>
            ))}
            {spot && (
              <>
                <div>
                  <dt>{t('Votre position')}</dt>
                  <dd>
                    <Sigles text={spot.position} />
                  </dd>
                </div>
                <div>
                  <dt>{t('Pot')}</dt>
                  <dd>{bb(spot.pot)}</dd>
                </div>
                {spot.toCall > 0 && (
                  <div>
                    <dt>{t('À suivre')}</dt>
                    <dd>{bb(spot.toCall)}</dd>
                  </div>
                )}
                <div>
                  <dt>{t('Votre tapis')}</dt>
                  <dd>{bb(spot.state.stacks[spot.scenario.hero])}</dd>
                </div>
              </>
            )}
          </dl>
        )}
        {question.assumptions.length > 0 && (
          <ul className="hypotheses" aria-label={t('Hypothèses')}>
            {question.assumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}

        <ol className={chosen ? 'choix' : 'choix choix-barre'} aria-label={t('Vos choix')}>
          {question.choices.map((c, i) => (
            <li
              key={c.label}
              data-verdict={chosen ? c.verdict : undefined}
              data-choisi={choice === i || undefined}
            >
              <button type="button" disabled={chosen !== null} onClick={() => answer(i)}>
                <kbd aria-hidden="true">{i + 1}</kbd>
                <span>{c.label}</span>
                {chosen && (
                  <span className="choix-verdict">
                    <VerdictMark verdict={c.verdict} />
                  </span>
                )}
              </button>
              {chosen && (
                <p>
                  <Sigles text={c.why} />
                </p>
              )}
            </li>
          ))}
        </ol>

        {chosen && choice !== null && (
          <section
            className="correction"
            data-verdict={chosen.verdict}
            aria-labelledby="correction-titre"
          >
            <h3 id="correction-titre" ref={verdictRef} tabIndex={-1}>
              {TITLES[chosen.verdict]}
            </h3>
            {deal?.hole && <Deal {...deal} hole={deal.hole} />}
            <p>
              <Sigles text={question.explanation} />
            </p>
            {spot?.requiredEquity != null && (
              <EquityCheck spot={spot} required={spot.requiredEquity} />
            )}
            <p className="nature">
              <strong>{BASIS_LABELS[question.basis].name}.</strong>{' '}
              {BASIS_LABELS[question.basis].detail}
            </p>
            {question.lessons.length > 0 && (
              <p>
                {t('Pour approfondir :')}{' '}
                {question.lessons.map((id, i) => (
                  <span key={id}>
                    {i > 0 && ', '}
                    <a href={href(`/apprendre/${id}`)}>{lessonTitle(id)}</a>
                  </span>
                ))}
              </p>
            )}
            {spot && (
              <p>
                <a href={href(`/jouer?spot=${spot.scenario.id}`)}>
                  {t('Jouer la suite de ce spot contre un bot')}
                </a>
              </p>
            )}
            {after(choice)}
          </section>
        )}
      </div>
    </article>
  );
}

/** Calcule l'équité contre la range supposée, pour que le conseil reste vérifiable. */
function EquityCheck({
  spot,
  required,
}: {
  spot: ReturnType<typeof resolveScenario>;
  required: number;
}) {
  const { scenario } = spot;
  const villain = scenario.villain;
  const hero = scenario.setup.holes[scenario.hero]!;
  const result = useAsync(villain ? scenario.id : null, () =>
    compute('equity', {
      hands: [hero, villain!.range],
      board: scenario.setup.board,
      seed: scenario.id,
    }),
  );
  return (
    <dl className="donnees">
      <div>
        <dt>{t('Équité nécessaire pour suivre')}</dt>
        <dd>
          {pct(required)} <span className="nature">{t('exact')}</span>
        </dd>
      </div>
      {villain && (
        <div>
          <dt>{t('Votre équité contre la range supposée')}</dt>
          <dd>
            {result.data
              ? pct(result.data.equity[0])
              : result.error
                ? t('indisponible')
                : t('calcul…')}{' '}
            {result.data && (
              <span className="nature">
                {result.data.method === 'exact'
                  ? t('exact pour cette range')
                  : t('estimation, ± {x} points', {
                      x: (result.data.margin[0] * 100).toFixed(1).replace('.', ','),
                    })}
              </span>
            )}
          </dd>
        </div>
      )}
      {villain && (
        <div className="donnees-large">
          <dt>{t('Range supposée')}</dt>
          <dd>
            <code>{villain.range}</code>
            <br />
            <Sigles text={villain.why} />
          </dd>
        </div>
      )}
    </dl>
  );
}
