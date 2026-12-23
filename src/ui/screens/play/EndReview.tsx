import type { Action, HandState } from '../../../domain/hand.ts';
import { summarize } from '../../../strategy/review.ts';
import { DecisionCounts, ToWork } from '../../components/Decisions.tsx';
import { ErrorNote } from '../../components/Page.tsx';
import { actionText } from '../../components/PokerTable.tsx';
import { VerdictMark } from '../../components/Verdict.tsx';
import { compute } from '../../compute.ts';
import { useAsync } from '../../hooks.ts';
import { nbsp, t } from '../../i18n.ts';
import { BASIS_LABELS, STREET_LABELS } from '../../labels.ts';
import type { Game } from './game.ts';

/** Bilan d'une main finie : la même revue que dans « Analyser », sans rien enregistrer. */
export function EndReview({
  game,
  actions,
  state,
}: {
  game: Game;
  actions: Action[];
  state: HandState;
}) {
  const { setup, hero, given } = game;
  const { data, error } = useAsync(`${game.seed} ${JSON.stringify(actions)}`, () =>
    compute('review', { setup, actions, hero }),
  );
  // Les actions d'une situation reprise ont été données, pas choisies.
  const decisions = data?.decisions.filter((d) => d.index >= given);
  const summary = decisions && summarize(decisions);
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
          <ol className="liste bilan">
            {decisions.map((d) => (
              <li key={d.index} data-verdict={d.verdict}>
                <span>
                  {STREET_LABELS[d.street]}
                  {'\u00a0:'} {actionText(state.log[d.index], true, t('Vous'))}
                </span>
                <VerdictMark verdict={d.verdict} />
                {(d.verdict !== 'best' || d.sizing) && (
                  <p>
                    {d.verdict !== 'best' && nbsp(d.why)} {d.sizing && nbsp(d.sizing)}
                  </p>
                )}
              </li>
            ))}
          </ol>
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
    </section>
  );
}
