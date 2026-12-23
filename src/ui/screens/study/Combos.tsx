import { useState } from 'react';
import { breakdown } from '../../../strategy/odds.ts';
import { cellOfCards, emptyRange, parseHolding } from '../../../strategy/ranges.ts';
import { MADE_HANDS } from '../../../strategy/strength.ts';
import { CardField, readCards } from '../../components/CardField.tsx';
import { HoldingField, readHolding } from '../../components/HoldingField.tsx';
import { num, pct, t } from '../../i18n.ts';
import { DRAW_LABELS, MADE_LABELS } from '../../labels.ts';

export function Combos() {
  const [range, setRange] = useState('22+, ATs+, KTs+, QTs+, JTs, T9s, 98s, AJo+, KQo');
  const [board, setBoard] = useState('Kh 8h 3c');
  const [dead, setDead] = useState('');
  const cards = readCards(board) ?? [];
  const removed = readCards(dead) ?? [];
  const known = [...cards, ...removed];
  const ready =
    [0, 3, 4, 5].includes(cards.length) &&
    new Set(known).size === known.length &&
    range.trim() !== '' &&
    !('error' in readHolding(range, known));
  const combos = ready ? parseHolding(range, known) : null;
  const split = combos && cards.length >= 3 ? breakdown(combos, cards) : null;
  const total = combos?.weight.reduce((a, b) => a + b, 0) ?? 0;
  // Sans tableau : paires, assorties, dépareillées.
  const kinds = combos && !split ? shapes(combos) : null;
  const row = (label: string, n: number) => (
    <tr key={label}>
      <th scope="row">
        {label}
        <span className="jauge" aria-hidden="true">
          <span style={{ width: `${(100 * n) / total}%` }} />
        </span>
      </th>
      <td>{num(n, 1)}</td>
      <td>{pct(n / total)}</td>
    </tr>
  );
  const head = (first: string) => (
    <thead>
      <tr>
        <th scope="col">{first}</th>
        <th scope="col">{t('Combinaisons')}</th>
        <th scope="col">{t('Part')}</th>
      </tr>
    </thead>
  );
  return (
    <div className="etude etude-large">
      <div className="formulaire">
        <HoldingField label={t('Range')} value={range} onChange={setRange} board={known} />
        <CardField label={t('Tableau')} value={board} max={5} used={removed} onChange={setBoard} />
        <CardField
          label={t('Vos cartes, retirées de la range')}
          value={dead}
          max={2}
          used={cards}
          onChange={setDead}
        />
      </div>
      <section role="status">
        <h2>{t('Contenu de la range')}</h2>
        {!ready ? (
          <p>{t('Complétez la range, et un tableau de 0, 3, 4 ou 5 cartes.')}</p>
        ) : (
          <>
            <p>{t('{n} combinaisons possibles.', { n: num(total, 1) })}</p>
            {split && (
              <table className="tableau-donnees">
                {head(t('Main faite'))}
                <tbody>
                  {[...MADE_HANDS]
                    .reverse()
                    .filter((m) => split.made.has(m))
                    .map((m) => row(MADE_LABELS[m], split.made.get(m)!))}
                </tbody>
              </table>
            )}
            {split && split.draws.size > 0 && (
              <table className="tableau-donnees">
                {head(t('Tirage'))}
                <tbody>{[...split.draws].map(([d, n]) => row(DRAW_LABELS[d], n))}</tbody>
              </table>
            )}
            {kinds && (
              <table className="tableau-donnees">
                {head(t('Forme'))}
                <tbody>{kinds.map(([label, n]) => row(label, n))}</tbody>
              </table>
            )}
            <p className="nature">
              {t(
                'Dénombrement exact, cartes connues retirées. Une main peut cumuler deux tirages.',
              )}
            </p>
          </>
        )}
      </section>
    </div>
  );
}

function shapes(combos: ReturnType<typeof parseHolding>): [string, number][] {
  const byCell = emptyRange();
  combos.weight.forEach((w, i) => (byCell[cellOfCards(combos.a[i], combos.b[i])] += w));
  let pairs = 0;
  let suited = 0;
  let offsuit = 0;
  byCell.forEach((w, i) => {
    const r = Math.floor(i / 13);
    const c = i % 13;
    if (r === c) pairs += w;
    else if (c > r) suited += w;
    else offsuit += w;
  });
  return [
    [t('Paires'), pairs],
    [t('Assorties'), suited],
    [t('Dépareillées'), offsuit],
  ];
}
