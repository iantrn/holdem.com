import { useState } from 'react';
import {
  CHART_ASSUMPTIONS,
  CHART_VERSION,
  chartRanges,
  HEADS_UP_ASSUMPTIONS,
  type Chart,
} from '../../../strategy/charts.ts';
import { cellName, CELLS, rangeShare } from '../../../strategy/ranges.ts';
import { getChartScores, saveChartScore } from '../../../storage/repo.ts';
import {
  chartMove,
  checkChart,
  currentScore,
  OUTCOMES,
  type ChartCheck,
  type ChartMove,
  type Outcome,
} from '../../../training/chart-memory.ts';
import { now } from '../../clock.ts';
import { ErrorNote } from '../../components/Page.tsx';
import { RangeGrid, RangeLegend, type RangeLayer } from '../../components/RangeGrid.tsx';
import { focusOnMount, useData } from '../../hooks.ts';
import { num, pct, plural, t } from '../../i18n.ts';
import { href } from '../../router.ts';

const TONES: Record<Outcome, RangeLayer['tone']> = {
  right: 'fort',
  missed: 'manque',
  extra: 'alerte',
  wrong: 'neutre',
};
const LABELS: Record<Outcome, string> = {
  right: t('Juste'),
  missed: t('Oubliée'),
  extra: t('En trop'),
  wrong: t('Mauvaise action'),
};
const COLUMNS: Record<Outcome, string> = {
  right: t('Justes'),
  missed: t('Oubliées'),
  extra: t('En trop'),
  wrong: t('Mauvaise action'),
};

/** Arrondi vers le bas : seule une copie parfaite affiche 100 %. */
export const overlapText = (overlap: number): string => pct(Math.floor(overlap * 100) / 100, 0);

const blank = (): ChartMove[] => new Array<ChartMove>(CELLS).fill('fold');

/** Grille vide à remplir de mémoire, puis comparée case par case avec la charte. */
export function ChartMemory({ chart }: { chart: Chart }) {
  const [painted, setPainted] = useState(blank);
  const [brush, setBrush] = useState<ChartMove>('raise');
  const [check, setCheck] = useState<ChartCheck>();
  const [cell, setCell] = useState<number>();
  // Une copie reprise après la correction n'est plus faite de mémoire : son score n'est pas gardé.
  const [helped, setHelped] = useState(false);
  const [error, setError] = useState('');
  const scores = useData('chartes', getChartScores);
  const best = currentScore(scores.data, chart.id);
  const names: Record<ChartMove, string> = {
    raise: chart.raiseLabel,
    call: t('Suivre'),
    fold: t('Se coucher'),
  };
  const drawn = (move: ChartMove) => painted.map((m) => (m === move ? 1 : 0));
  const moves: ChartMove[] = chart.call ? ['raise', 'call'] : ['raise'];
  const layers: RangeLayer[] = check
    ? OUTCOMES.filter((o) => check.combos[o]).map((o) => ({
        range: check.cells[o],
        tone: TONES[o],
        label: LABELS[o],
      }))
    : moves.map((m) => ({
        range: drawn(m),
        tone: m === 'raise' ? 'fort' : 'pale',
        label: names[m],
      }));
  const { raise, call } = chartRanges(chart);

  const describe = (c: number): string => {
    const [asked, given] = [chartMove(chart, c), painted[c]];
    if (asked === given)
      return t('{main} : juste, {action}.', {
        main: cellName(c),
        action: names[asked].toLowerCase(),
      });
    return t('{main} : la charte dit « {asked} », vous avez peint « {given} ».', {
      main: cellName(c),
      asked: names[asked].toLowerCase(),
      given: names[given].toLowerCase(),
    });
  };
  const verify = () => {
    const result = checkChart(chart, painted);
    setCheck(result);
    setCell(undefined);
    if (helped) return;
    saveChartScore(chart.id, {
      overlap: result.overlap,
      at: now(),
      version: CHART_VERSION,
    }).catch((e: Error) => setError(t('Enregistrement impossible. {e}', { e: e.message })));
  };
  const resume = (grid: ChartMove[], corrected: boolean) => {
    setPainted(grid);
    setHelped(corrected);
    setCheck(undefined);
  };
  const empty = painted.every((m) => m === 'fold');

  return (
    <div className="etude">
      <div className="formulaire">
        <h2>{chart.title}</h2>
        {check ? (
          <>
            <div role="status">
              <h3 tabIndex={-1} ref={focusOnMount}>
                {check.overlap === 1
                  ? t('Copie parfaite')
                  : t('Recouvrement : {x}', { x: overlapText(check.overlap) })}
              </h3>
              <p>
                {t('Votre copie joue {a} des mains, la charte {b}.', {
                  a: pct(rangeShare(painted.map((m) => (m === 'fold' ? 0 : 1)))),
                  b: pct(rangeShare(raise) + rangeShare(call)),
                })}
              </p>
            </div>
            <dl className="donnees">
              {OUTCOMES.filter((o) => o !== 'wrong' || chart.call).map((o) => (
                <div key={o}>
                  <dt>{COLUMNS[o]}</dt>
                  <dd>{num(check.combos[o])}</dd>
                </div>
              ))}
            </dl>
            <p role="status">
              {cell === undefined
                ? t('Touchez une case pour comparer les deux actions.')
                : describe(cell)}
            </p>
            <p>{chart.note}</p>
            <div className="actions">
              <button type="button" className="bouton" onClick={() => resume(blank(), false)}>
                {t('Recommencer')}
              </button>
              <button
                type="button"
                className="bouton bouton-clair"
                onClick={() => resume(painted, true)}
              >
                {t('Corriger ma copie')}
              </button>
              <a className="bouton bouton-clair" href={href(`/etudier/chartes/${chart.id}`)}>
                {t('Voir la charte')}
              </a>
            </div>
          </>
        ) : (
          <>
            <p>
              {t(
                'Peignez les mains que la charte joue. Une case laissée vide veut dire « se coucher ».',
              )}
            </p>
            {moves.length > 1 && (
              <fieldset className="cases">
                <legend>{t('Action à peindre')}</legend>
                {moves.map((m) => (
                  <label key={m}>
                    <input
                      type="radio"
                      name="action"
                      checked={brush === m}
                      onChange={() => setBrush(m)}
                    />
                    <span
                      className={`pastille pastille-${m === 'raise' ? 'fort' : 'pale'}`}
                      aria-hidden="true"
                    />
                    {names[m]}
                  </label>
                ))}
              </fieldset>
            )}
            <div className="actions">
              <button type="button" className="bouton" disabled={empty} onClick={verify}>
                {t('Vérifier')}
              </button>
              <button
                type="button"
                className="bouton bouton-clair"
                disabled={empty}
                onClick={() => setPainted(blank())}
              >
                {t('Vider la grille')}
              </button>
              <a className="bouton bouton-clair" href={href(`/etudier/chartes/${chart.id}`)}>
                {t('Revoir la charte')}
              </a>
            </div>
          </>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        {helped && (
          <p className="nature">
            {t('Copie reprise après correction : son score n’est pas gardé.')}
          </p>
        )}
        {best && (
          <p className="nature">
            {t('Meilleure copie : {x} de recouvrement.', { x: overlapText(best.overlap) })}
          </p>
        )}
      </div>
      <div className="etude-grille">
        <RangeGrid
          layers={layers}
          label={check ? t('Comparaison avec la charte') : t('Votre copie de la charte')}
          selected={check && cell}
          onSelect={check && setCell}
          describeCell={check && describe}
          isOn={check ? undefined : (c) => painted[c] === brush}
          onPaint={
            check
              ? undefined
              : (c, on) =>
                  setPainted((grid) => grid.map((m, i) => (i === c ? (on ? brush : 'fold') : m)))
          }
        />
        {check ? (
          <>
            <RangeLegend layers={layers} />
            <p className="nature">
              <strong>{t('Exact.')}</strong>{' '}
              {t(
                'Recouvrement : combinaisons justes, sur celles que la charte ou votre copie joue. La charte, elle, est heuristique.',
              )}{' '}
              {chart.spot === 'tete-a-tete' ? HEADS_UP_ASSUMPTIONS : CHART_ASSUMPTIONS}
            </p>
          </>
        ) : (
          <p className="nature">
            {plural(
              painted.filter((m) => m !== 'fold').length,
              '{n} case peinte sur 169.',
              '{n} cases peintes sur 169.',
            )}
          </p>
        )}
      </div>
    </div>
  );
}
