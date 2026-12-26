import type { Advice } from '../../strategy/advice.ts';
import { positionOf, type Action, type HandState } from '../../domain/hand.ts';
import { lessonTitle } from '../../content/titles.ts';
import { CONCEPT_LESSON } from '../../content/concepts.ts';
import { bb, firstSentence, nbsp, num, pct, t } from '../i18n.ts';
import '../styles/action.css';
import {
  BASIS_LABELS,
  CONCEPT_LABELS,
  DRAW_LABELS,
  MADE_LABELS,
  STREET_LABELS,
} from '../labels.ts';
import { drillPath } from '../paths.ts';
import { href } from '../router.ts';
import { RangeGrid } from './RangeGrid.tsx';
import { VerdictMark } from './Verdict.tsx';
import { Volet } from './Volet.tsx';

export const LINE_LABELS = {
  fold: t('Se coucher'),
  check: t('Parole'),
  call: t('Suivre'),
  bet: t('Miser'),
  raise: t('Relancer'),
};

/** Les lignes possibles et une phrase ; faits calculés et hypothèses dans deux volets, clairement séparés. */
export function AdvicePanel({
  advice,
  state,
  played,
}: {
  advice: Advice;
  state: HandState;
  played?: Action;
}) {
  const { facts, equity, opponents, lines } = advice;
  const outs = facts.outs.reduce((n, g) => n + g.cards.length, 0);
  const basis = BASIS_LABELS[advice.basis];
  const nameOf = (l: Advice['lines'][number]) =>
    LINE_LABELS[l.type] +
    (l.to === undefined ? '' : ` ${l.type === 'raise' ? t('à') : ''} ${bb(l.to)}`);
  const main =
    lines.find((l) => l.type === played?.type) ?? lines.find((l) => l.verdict === 'best');
  return (
    <div className="conseil">
      <h3>{t('Les lignes possibles')}</h3>
      <ul className="lignes">
        {lines.map((l) => (
          <li
            key={l.type}
            data-verdict={l.verdict}
            data-jouee={played?.type === l.type || undefined}
          >
            <strong>{nameOf(l)}</strong> <VerdictMark verdict={l.verdict} />
            {played?.type === l.type && (
              <span className="ligne-jouee">
                <span aria-hidden="true">← </span>
                {t('Votre choix')}
              </span>
            )}
          </li>
        ))}
      </ul>
      <p>
        <span className="etiquette">{basis.name}</span> {main && firstSentence(nbsp(main.why))}
      </p>

      <Volet title={t('Pourquoi')} hint={t('équité, ranges supposées')}>
        <ul className="puces">
          {lines.map((l) => (
            <li key={l.type}>
              <strong>{nameOf(l)}</strong>
              {'\u00a0:'} {nbsp(l.why)}
            </li>
          ))}
        </ul>
        <h3>{t('Ce qui est certain')}</h3>
        <dl className="donnees">
          <div>
            <dt>{t('Pot')}</dt>
            <dd>{bb(facts.pot)}</dd>
          </div>
          {facts.toCall > 0 && (
            <div>
              <dt>{t('À suivre')}</dt>
              <dd>{bb(facts.toCall)}</dd>
            </div>
          )}
          {facts.requiredEquity !== null && (
            <div>
              <dt>{t('Équité nécessaire pour suivre')}</dt>
              <dd>{pct(facts.requiredEquity)}</dd>
            </div>
          )}
          <div>
            <dt>{t('Tapis effectif')}</dt>
            <dd>{bb(facts.effectiveStack)}</dd>
          </div>
          {facts.spr !== null && (
            <div>
              <dt>{t('Rapport tapis/pot')}</dt>
              <dd>{num(facts.spr, 1)}</dd>
            </div>
          )}
          {facts.hand && (
            <div>
              <dt>{t('Votre main')}</dt>
              <dd>
                {[
                  ...(facts.hand.made === 'rien' && facts.hand.draws.length
                    ? []
                    : [MADE_LABELS[facts.hand.made]]),
                  ...facts.hand.draws.map((d) => DRAW_LABELS[d]),
                ].join(', ')}
              </dd>
            </div>
          )}
          {outs > 0 && (
            <div>
              <dt>{t('Cartes qui améliorent')}</dt>
              <dd>{outs}</dd>
            </div>
          )}
        </dl>

        {equity && (
          <>
            <h3>{t('Ce qui est estimé')}</h3>
            <dl className="donnees">
              <div>
                <dt>
                  {opponents.length > 1
                    ? t('Votre équité contre les ranges supposées')
                    : t('Votre équité contre la range supposée')}
                </dt>
                <dd>
                  {pct(equity.value)}{' '}
                  <span className="nature">
                    {equity.method === 'exact'
                      ? t('exact pour cette range')
                      : t('estimation, {n} tirages, ± {x} points', {
                          n: num(equity.trials),
                          x: num(equity.margin * 100, 1),
                        })}
                  </span>
                </dd>
              </div>
            </dl>
          </>
        )}
        {opponents.map((o) => (
          <details key={o.seat} className="range-supposee">
            <summary>
              {t('Range supposée de {nom}', {
                nom: positionOf(o.seat, state.config.button, state.stacks.length),
              })}
            </summary>
            <ol className="puces">
              {o.steps.map((s) => (
                <li key={s.street}>
                  {STREET_LABELS[s.street]}
                  {'\u00a0:'} {s.text}.
                </li>
              ))}
            </ol>
            <RangeGrid
              layers={[{ range: o.grid, tone: 'fort', label: t('Poids') }]}
              label={t('Range supposée, plus la case est remplie, plus la main est probable')}
            />
          </details>
        ))}

        <ul className="liens">
          {advice.concepts.map((c) => (
            <li key={c}>
              {CONCEPT_LABELS[c]}
              {'\u00a0:'}{' '}
              <a href={href(`/apprendre/${CONCEPT_LESSON[c]}`)}>
                {t('leçon « {titre} »', { titre: lessonTitle(CONCEPT_LESSON[c]) })}
              </a>
              , <a href={href(drillPath({ concepts: [c] }))}>{t('exercices')}</a>
            </li>
          ))}
        </ul>
      </Volet>
      <Volet title={t('Détails')} hint={t('méthode, hypothèses')}>
        <p>
          <strong>{basis.name}.</strong> {basis.detail} {advice.assumptions.join(' ')}
        </p>
      </Volet>
    </div>
  );
}
