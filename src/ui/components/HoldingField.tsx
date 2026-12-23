import { useId, type ReactNode } from 'react';
import type { Card } from '../../domain/cards.ts';
import { CHARTS } from '../../strategy/charts.ts';
import { parseHolding } from '../../strategy/ranges.ts';
import { searchItems } from '../../storage/repo.ts';
import { useData } from '../hooks.ts';
import { num, pct, plural, t } from '../i18n.ts';

const choose2 = (n: number) => (n * (n - 1)) / 2;

/** Décrit une main ou une range saisie, ou explique l'erreur. */
export function readHolding(
  text: string,
  board: readonly Card[],
): { count: number; share: number } | { error: string } {
  try {
    const combos = parseHolding(text, board);
    const count = combos.weight.reduce((a, b) => a + b, 0);
    return { count, share: count / choose2(52 - board.length) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Main précise (« AhKh ») ou range (« 77+, AKs »), avec reprise d'une charte ou d'une range enregistrée. */
export function HoldingField({
  label,
  value,
  onChange,
  board = [],
  action,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  board?: readonly Card[];
  action?: ReactNode;
}) {
  const id = useId();
  const saved = useData('ranges-choix', () => searchItems('ranges', { limit: 100 }));
  const read = value.trim() ? readHolding(value, board) : null;
  const error = read && 'error' in read ? read.error : '';
  return (
    <div className="saisie-main">
      <label htmlFor={id}>{label}</label>
      <div className="saisie-main-ligne">
        <input
          id={id}
          value={value}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={error !== ''}
          aria-describedby={`${id}-etat`}
          onChange={(e) => onChange(e.target.value)}
        />
        <select
          aria-label={t('{x} : reprendre une range', { x: label })}
          value=""
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{t('Reprendre…')}</option>
          <option value="random">{t('Toutes les mains')}</option>
          {!!saved.data?.items.length && (
            <optgroup label={t('Vos ranges')}>
              {saved.data.items.map((r) => (
                <option key={r.id} value={r.range}>
                  {r.name}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label={t('Chartes')}>
            {CHARTS.flatMap((c) => [
              <option key={c.id} value={c.raise}>
                {c.title}
                {c.call && ` (${c.raiseLabel.toLowerCase()})`}
              </option>,
              c.call && (
                <option key={`${c.id}-c`} value={c.call}>
                  {c.title} ({t('suivre')})
                </option>
              ),
            ])}
          </optgroup>
        </select>
        {action}
      </div>
      <p id={`${id}-etat`} className={error ? 'champ-erreur' : 'nature'}>
        {error ||
          (read && 'count' in read
            ? `${plural(read.count, '{n} combinaison', '{n} combinaisons').replace(String(read.count), num(read.count, 1))}, ${pct(read.share)} ${t('des mains')}`
            : t('Une main, AhKh, ou une range, 77+, AJs+, KQo'))}
      </p>
    </div>
  );
}
