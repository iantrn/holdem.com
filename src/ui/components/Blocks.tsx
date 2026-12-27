import type { LessonBlock } from '../../content/types.ts';
import { chartById, chartRanges } from '../../strategy/charts.ts';
import { parseRange } from '../../strategy/ranges.ts';
import { t } from '../i18n.ts';
import { Cards } from './Card.tsx';
import { Check } from './Check.tsx';
import { Rich } from './Page.tsx';
import { RangeGrid, RangeLegend, type RangeLayer } from './RangeGrid.tsx';

function layersOf(block: Extract<LessonBlock, { type: 'range' }>): RangeLayer[] {
  const chart = block.chart ? chartById(block.chart) : undefined;
  if (!chart)
    return [{ range: parseRange(block.range ?? ''), tone: 'fort', label: t('Dans la range') }];
  const { raise, call } = chartRanges(chart);
  const layers: RangeLayer[] = [{ range: raise, tone: 'fort', label: t('Relancer') }];
  if (call.some((w) => w > 0)) layers.push({ range: call, tone: 'pale', label: t('Suivre') });
  return layers;
}

export function Block({ block }: { block: LessonBlock }) {
  switch (block.type) {
    case 'title':
      return <h3>{block.text}</h3>;
    case 'text':
      return (
        <p>
          <Rich text={block.text} />
        </p>
      );
    case 'list':
      return (
        <ul className="puces">
          {block.items.map((item) => (
            <li key={item}>
              <Rich text={item} />
            </li>
          ))}
        </ul>
      );
    case 'key':
      return (
        <p className="note retenir">
          <strong>{t('À retenir')}</strong> <Rich text={block.text} />
        </p>
      );
    case 'cards':
      return (
        <figure className="exemple">
          <div className="exemple-cartes">
            {block.hole && (
              <span>
                <Cards cards={block.hole} held />
                <small>{t('Vous')}</small>
              </span>
            )}
            {block.board && (
              <span>
                <Cards cards={block.board} />
                <small>{t('Tableau')}</small>
              </span>
            )}
            {block.rival && (
              <span>
                <Cards cards={block.rival} />
                <small>{t('Adversaire')}</small>
              </span>
            )}
          </div>
          <figcaption>
            <Rich text={block.caption} />
          </figcaption>
        </figure>
      );
    case 'table':
      return (
        <figure className="exemple">
          <div className="tableau-cadre" tabIndex={0} role="region" aria-label={block.caption}>
            <table>
              <thead>
                <tr>
                  {block.head.map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row) => (
                  <tr key={row.join()}>
                    {row.map((cell, i) =>
                      i === 0 ? (
                        <th key={i} scope="row">
                          {cell}
                        </th>
                      ) : (
                        <td key={i}>{cell}</td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <figcaption>
            <Rich text={block.caption} />
          </figcaption>
        </figure>
      );
    case 'range': {
      const layers = layersOf(block);
      return (
        <figure className="exemple">
          <RangeGrid layers={layers} label={block.caption} />
          <RangeLegend layers={layers} />
          <figcaption>
            <Rich text={block.caption} />
          </figcaption>
        </figure>
      );
    }
    case 'check':
      return <Check question={block.question} />;
  }
}
