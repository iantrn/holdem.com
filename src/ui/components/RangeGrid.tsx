import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { CELLS, cellName, formatRange, rangeShare, type Range } from '../../strategy/ranges.ts';
import { pct, t } from '../i18n.ts';
import '../styles/grid.css';

export interface RangeLayer {
  range: Range;
  /** Une couche pleine se lit en texte clair, une couche pâle en texte sombre. */
  tone: 'fort' | 'pale' | 'alerte';
  label: string;
}

interface Props {
  layers: RangeLayer[];
  /** Rend la grille modifiable : la case prend l'état voulu. */
  onPaint?: (cell: number, on: boolean) => void;
  /** Case mise en avant et sélection en lecture. */
  selected?: number;
  onSelect?: (cell: number) => void;
  label: string;
}

const COLORS = { fort: 'var(--bleu)', pale: 'var(--grille-pale)', alerte: 'var(--rouge-plein)' };

function cellStyle(layers: RangeLayer[], cell: number) {
  const stops: string[] = [];
  let at = 0;
  let strongest = { weight: 0, tone: '' };
  for (const { range, tone } of layers) {
    const w = Math.min(range[cell], 1 - at);
    if (w <= 0) continue;
    stops.push(`${COLORS[tone]} ${at * 100}% ${(at + w) * 100}%`);
    at += w;
    if (w > strongest.weight) strongest = { weight: w, tone };
  }
  if (!stops.length) return undefined;
  if (at < 1) stops.push(`transparent ${at * 100}% 100%`);
  const light = strongest.tone !== 'pale' && strongest.weight >= 0.5;
  return {
    background: `linear-gradient(to right, ${stops.join(', ')})`,
    color: light ? '#fff' : 'var(--encre)',
  };
}

const describe = (layers: RangeLayer[], cell: number): string => {
  const parts = layers
    .filter((l) => l.range[cell] > 0)
    .map((l) => (l.range[cell] < 1 ? `${l.label} ${pct(l.range[cell], 0)}` : l.label));
  return `${cellName(cell)} : ${parts.join(', ') || t('hors range')}`;
};

/** Grille 13 × 13 : paires sur la diagonale, assorties au-dessus, dépareillées en dessous. */
export function RangeGrid({ layers, onPaint, selected, onSelect, label }: Props) {
  const interactive = Boolean(onPaint ?? onSelect);
  const [focus, setFocus] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const painting = useRef<boolean | null>(null);
  const cells = useMemo(() => Array.from({ length: CELLS }, (_, i) => i), []);
  const inRange = (cell: number) => layers.some((l) => l.range[cell] > 0);

  if (!interactive)
    return (
      <div className="grille" role="img" aria-label={label}>
        {cells.map((c) => (
          <span key={c} style={cellStyle(layers, c)} title={describe(layers, c)}>
            {cellName(c)}
          </span>
        ))}
      </div>
    );

  const cellAt = (e: PointerEvent): number | null => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const cell = el instanceof HTMLElement ? el.dataset.case : undefined;
    return cell === undefined ? null : Number(cell);
  };
  const move = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 13, ArrowUp: -13 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = focus + step;
    if (next < 0 || next >= CELLS) return;
    if (Math.abs(step) === 1 && Math.floor(next / 13) !== Math.floor(focus / 13)) return;
    setFocus(next);
    grid.current?.querySelector<HTMLElement>(`[data-case="${next}"]`)?.focus();
  };
  return (
    <div
      ref={grid}
      className={`grille grille-active${onPaint ? ' grille-peinture' : ''}`}
      role="group"
      aria-label={label}
      onKeyDown={move}
      onPointerDown={(e) => {
        const cell = cellAt(e);
        if (!onPaint || cell === null || e.button !== 0) return;
        painting.current = !inRange(cell);
        onPaint(cell, painting.current);
        setFocus(cell);
      }}
      onPointerMove={(e) => {
        const cell = cellAt(e);
        if (!onPaint || painting.current === null || cell === null) return;
        if (e.buttons === 0) painting.current = null;
        else if (inRange(cell) !== painting.current) onPaint(cell, painting.current);
      }}
      onPointerUp={() => (painting.current = null)}
      onPointerCancel={() => (painting.current = null)}
    >
      {cells.map((c) => (
        <button
          key={c}
          type="button"
          data-case={c}
          tabIndex={c === focus ? 0 : -1}
          style={cellStyle(layers, c)}
          aria-label={describe(layers, c)}
          aria-pressed={onPaint ? inRange(c) : selected === c}
          onFocus={() => setFocus(c)}
          onClick={(e) => {
            // Au pointeur, la case a déjà changé à l'appui : seul le clavier passe ici.
            if (onPaint && e.detail === 0) onPaint(c, !inRange(c));
            onSelect?.(c);
          }}
        >
          {cellName(c)}
        </button>
      ))}
    </div>
  );
}

/** Légende avec part des mains, et version texte de chaque couche. */
export function RangeLegend({ layers }: { layers: RangeLayer[] }) {
  return (
    <ul className="grille-legende">
      {layers.map((l) => (
        <li key={l.label}>
          <span className={`pastille pastille-${l.tone}`} aria-hidden="true" />
          <span>
            <strong>{l.label}</strong> {pct(rangeShare(l.range))}{' '}
            <code>{formatRange(l.range) || t('aucune main')}</code>
          </span>
        </li>
      ))}
    </ul>
  );
}
