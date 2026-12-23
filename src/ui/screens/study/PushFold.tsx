import { useState } from 'react';
import { cellName } from '../../../strategy/ranges.ts';
import { PUSH_FOLD, PUSH_FOLD_GAME, PUSH_FOLD_METHOD } from '../../../strategy/pushfold.ts';
import { RangeGrid, RangeLegend, type RangeLayer } from '../../components/RangeGrid.tsx';
import { num, pct, t } from '../../i18n.ts';
import { BASIS_LABELS } from '../../labels.ts';
import { drillPath } from '../../paths.ts';
import { href } from '../../router.ts';

export function PushFold() {
  const [index, setIndex] = useState(() => PUSH_FOLD.findIndex((s) => s.stack === 10));
  const [side, setSide] = useState<'push' | 'call'>('push');
  const [cell, setCell] = useState<number>();
  const s = PUSH_FOLD[index];
  const layers: RangeLayer[] = [
    {
      range: s[side],
      tone: 'fort',
      label: side === 'push' ? t('Mettre à tapis') : t('Suivre le tapis'),
    },
  ];
  return (
    <div className="etude">
      <div className="etude-reglages formulaire">
        <label>
          {t('Tapis de chaque joueur : {n} bb', { n: num(s.stack, 1) })}
          <input
            type="range"
            min={0}
            max={PUSH_FOLD.length - 1}
            value={index}
            aria-valuetext={t('{n} grosses blindes', { n: num(s.stack, 1) })}
            onChange={(e) => setIndex(Number(e.target.value))}
          />
        </label>
        <fieldset className="cases">
          <legend>{t('Vous êtes')}</legend>
          <label>
            <input type="radio" checked={side === 'push'} onChange={() => setSide('push')} />
            {t('Petite blinde : tapis ou fold')}
          </label>
          <label>
            <input type="radio" checked={side === 'call'} onChange={() => setSide('call')} />
            {t('Grosse blinde : suivre ou fold')}
          </label>
        </fieldset>
        <p role="status">
          {cell === undefined
            ? t('Touchez une case pour lire sa fréquence.')
            : t('{main} : {x}', {
                main: cellName(cell),
                x: s[side][cell] === 0 ? t('se coucher') : pct(s[side][cell], 0),
              })}
        </p>
        <p>
          {t('Gain moyen de la petite blinde à l’équilibre : {x} bb par main.', {
            x: num(s.value, 3),
          })}
        </p>
        <a href={href(drillPath({ concepts: ['tapis-court'] }))}>{t('S’exercer à tapis court')}</a>
      </div>
      <div className="etude-grille">
        <RangeGrid
          layers={layers}
          selected={cell}
          onSelect={setCell}
          label={t('Équilibre à {n} bb', { n: num(s.stack, 1) })}
        />
        <RangeLegend layers={layers} />
        <p className="nature">
          <strong>{BASIS_LABELS.solveur.name}.</strong> {PUSH_FOLD_GAME} {PUSH_FOLD_METHOD}{' '}
          {t('Écart restant à l’équilibre parfait à cette profondeur : {x} bb par main.', {
            x: s.exploitability < 0.0001 ? t('moins de 0,0001') : num(s.exploitability, 4),
          })}
        </p>
      </div>
    </div>
  );
}
