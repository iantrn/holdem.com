import { useState } from 'react';
import {
  CHART_ASSUMPTIONS,
  chartById,
  chartRanges,
  CHARTS,
  HEADS_UP_ASSUMPTIONS,
  type Chart,
  type ChartSpot,
} from '../../../strategy/charts.ts';
import { getChartScores } from '../../../storage/repo.ts';
import { currentScore } from '../../../training/chart-memory.ts';
import { cellCombos, cellName } from '../../../strategy/ranges.ts';
import { RangeGrid, RangeLegend, type RangeLayer } from '../../components/RangeGrid.tsx';
import { useData } from '../../hooks.ts';
import { plural, t } from '../../i18n.ts';
import { BASIS_LABELS } from '../../labels.ts';
import { drillPath } from '../../paths.ts';
import { href, navigate } from '../../router.ts';
import { ChartMemory, overlapText } from './ChartMemory.tsx';

const SPOTS: Record<ChartSpot, string> = {
  ouverture: t('Personne n’a relancé'),
  'face-ouverture': t('Face à une ouverture'),
  'face-sur-relance': t('Face à une sur-relance'),
  'face-4-bet': t('Face à un 4-bet'),
  'tete-a-tete': t('En tête-à-tête'),
};

export function Charts({ id, memory }: { id: string | undefined; memory: boolean }) {
  const chart = chartById(id ?? '') ?? CHARTS[0];
  return memory ? <ChartMemory key={chart.id} chart={chart} /> : <Reader chart={chart} />;
}

function Reader({ chart }: { chart: Chart }) {
  const scores = useData('chartes', getChartScores);
  const best = currentScore(scores.data, chart.id);
  const [cell, setCell] = useState<number>();
  const { raise, call } = chartRanges(chart);
  const layers: RangeLayer[] = [{ range: raise, tone: 'fort', label: chart.raiseLabel }];
  if (chart.call) layers.push({ range: call, tone: 'pale', label: t('Suivre') });
  const spots = [...new Set(CHARTS.map((c) => c.spot))];
  const basis = BASIS_LABELS.heuristique;
  const move = (c: number) =>
    raise[c] > 0 ? chart.raiseLabel.toLowerCase() : call[c] > 0 ? t('suivre') : t('se coucher');
  return (
    <div className="etude">
      <div className="formulaire">
        <label>
          {t('Situation')}
          <select
            value={chart.id}
            onChange={(e) => navigate(`/etudier/chartes/${e.target.value}`, true)}
          >
            {spots.map((s) => (
              <optgroup key={s} label={SPOTS[s]}>
                {CHARTS.filter((c) => c.spot === s).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <p>{chart.note}</p>
        <p role="status">
          {cell === undefined
            ? t('Touchez une case pour lire l’action conseillée.')
            : t('{main} : {action}. {n}', {
                main: cellName(cell),
                action: move(cell),
                n: plural(cellCombos(cell), '{n} combinaison.', '{n} combinaisons.'),
              })}
        </p>
        <div className="actions">
          <a className="bouton" href={href(`/etudier/chartes/${chart.id}/memoire`)}>
            {t('Reconstituer de mémoire')}
          </a>
          <a
            className="bouton bouton-clair"
            href={href(`/etudier/ranges/nouvelle?charte=${chart.id}`)}
          >
            {t('Modifier une copie')}
          </a>
          <a
            className="bouton bouton-clair"
            href={href(
              drillPath({ concepts: [chart.spot === 'ouverture' ? 'ouverture' : 'sur-relance'] }),
            )}
          >
            {t('S’exercer')}
          </a>
        </div>
        {best && (
          <p className="nature">
            {t('Meilleure copie de mémoire : {x} de recouvrement.', {
              x: overlapText(best.overlap),
            })}
          </p>
        )}
      </div>
      <div className="etude-grille">
        <RangeGrid layers={layers} selected={cell} onSelect={setCell} label={chart.title} />
        <RangeLegend layers={layers} />
        <p className="nature">
          <strong>{basis.name}.</strong>{' '}
          {chart.spot === 'tete-a-tete' ? HEADS_UP_ASSUMPTIONS : CHART_ASSUMPTIONS}
        </p>
      </div>
    </div>
  );
}
