import { Fragment, type ReactNode } from 'react';
import type { Action, HandState } from '../../../domain/hand.ts';
import { summarize } from '../../../strategy/review.ts';
import { DecisionCounts, ToWork } from '../../components/Decisions.tsx';
import { ErrorNote } from '../../components/Page.tsx';
import { actionText } from '../../components/PokerTable.tsx';
import { StreetMark } from '../../components/StreetMark.tsx';
import { VerdictMark } from '../../components/Verdict.tsx';
import { Volet } from '../../components/Volet.tsx';
import { compute } from '../../compute.ts';
import { useAsync } from '../../hooks.ts';
import { firstSentence, nbsp, t } from '../../i18n.ts';
import { BASIS_LABELS, STREET_LABELS } from '../../labels.ts';
import { equityNote, type Game } from './game.ts';

/** Bilan d'une main finie : la même revue que dans « Analyser », sans rien enregistrer. */
export function EndReview({
  game,
  actions,
  state,
  children,
}: {
  game: Game;
  actions: Action[];
  state: HandState;
  /** Déroulé de la main, pour « Détails ». */
  children: ReactNode;
}) {
  const { setup, hero, given } = game;
  const { data, error } = useAsync(`${game.seed} ${JSON.stringify(actions)}`, () =>
    compute('review', { setup, actions, hero }),
  );
  // Les actions d'une situation reprise ont été données, pas choisies.
  const decisions = data?.decisions.filter((d) => d.index >= given);
  const summary = decisions && summarize(decisions);
  const wrong = decisions?.find((d) => d.verdict === 'mistake');
  const bases = [...new Set(decisions?.map((d) => d.advice.basis))];
  return (
    <section>
      <h2>{t('Vos décisions')}</h2>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!error && (
        <p role="status">
          {!summary ? (
            t('Relecture en cours…')
          ) : decisions.length ? (
            <DecisionCounts counts={summary.counts} />
          ) : (
            t('Vous n’avez pris aucune décision dans cette main.')
          )}
        </p>
      )}
      {!!decisions?.length && (
        <>
          <p>
            {bases.map((b) => (
              <Fragment key={b}>
                <span className="etiquette">{BASIS_LABELS[b].name}</span>{' '}
              </Fragment>
            ))}
            {wrong && (
              <>
                <strong>
                  {STREET_LABELS[wrong.street]}
                  {'\u00a0:'}
                </strong>{' '}
                {firstSentence(nbsp(wrong.why))}
              </>
            )}
          </p>
          <ol className="liste bilan">
            {decisions.map((d) => (
              <li key={d.index} data-verdict={d.verdict}>
                <details>
                  <summary>
                    <VerdictMark verdict={d.verdict} />
                    <StreetMark street={d.street} /> {STREET_LABELS[d.street]}
                    {'\u00a0:'} {actionText(state.log[d.index], true, t('Vous'))}
                  </summary>
                  <p>
                    {nbsp(d.why)} {d.sizing && nbsp(d.sizing)} {equityNote(d.advice)}
                  </p>
                </details>
              </li>
            ))}
          </ol>
        </>
      )}
      <Volet title={t('Détails')} hint={t('déroulé, méthode, leçons')}>
        {children}
        {!!decisions?.length && (
          <>
            <ToWork concepts={summary!.toWork} />
            <p className="nature">
              {bases.map((b) => (
                <span key={b}>
                  <strong>{BASIS_LABELS[b].name}.</strong> {BASIS_LABELS[b].detail}{' '}
                </span>
              ))}
              {t('Le résultat du coup n’entre pas dans ce jugement.')}
            </p>
          </>
        )}
      </Volet>
    </section>
  );
}
