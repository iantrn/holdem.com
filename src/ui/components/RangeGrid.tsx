import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { CELLS, cellName, formatRange, rangeShare, type Range } from '../../strategy/ranges.ts';
import { pct, t } from '../i18n.ts';
import '../styles/grid.css';

export interface RangeLayer {
  range: Range;
  tone: keyof typeof COLORS;
  label: string;
}

interface Props {
  layers: RangeLayer[];
  /** Rend la grille modifiable : la case prend l'état voulu. */
  onPaint?: ((cell: number, on: boolean) => void) | undefined;
  /** Avec plusieurs pinceaux : vrai si la case porte déjà celui qui est choisi. */
  isOn?: ((cell: number) => boolean) | undefined;
  /** Case mise en avant et sélection en lecture. */
  selected?: number | undefined;
  onSelect?: ((cell: number) => void) | undefined;
  /** Texte d'une case, quand les couches ne se lisent pas telles quelles. */
  describeCell?: ((cell: number) => string | null) | undefined;
  /** Intensité d'une case, de 0 à 1, à la place des couches. */
  shade?: ((cell: number) => number) | undefined;
  /** Nombre sous le nom d'une case, quand elle est assez grande. */
  note?: ((cell: number) => string | null) | undefined;
  label: string;
}

/** Couleur du fond, puis du texte posé dessus. Les mises vont de la plus petite à la plus grosse. */
const COLORS = {
  fort: ['var(--grille-forte)', '#fff'],
  pale: ['var(--grille-pale)', 'var(--encre)'],
  alerte: ['var(--rouge-plein)', '#fff'],
  neutre: ['var(--grille-neutre)', 'var(--encre)'],
  /** Case vide cernée : ce qui manque. */
  manque: ['var(--grille-vide)', 'var(--encre)'],
  mise1: ['var(--mise-1)', 'var(--sur-mise-1)'],
  mise2: ['var(--mise-2)', 'var(--sur-mise-2)'],
  mise3: ['var(--mise-3)', 'var(--sur-mise-3)'],
};

/** Contour net, puis fondu : sur une case partagée, le nom traverse deux fonds. */
const halo = (color: string) =>
  [-1, 0, 1]
    .flatMap((a) => [-1, 0, 1].map((b) => `${a}px ${b}px 0 ${color}`))
    .concat(`0 0 3px ${color}`)
    .join(', ');

function cellStyle(layers: RangeLayer[], cell: number) {
  const stops: string[] = [];
  let at = 0;
  // Le texte est posé au milieu de la case : il prend la couleur prévue pour le fond qui s'y trouve.
  let middle: RangeLayer['tone'] | undefined;
  for (const { range, tone } of layers) {
    const w = Math.min(range[cell], 1 - at);
    if (w <= 0) continue;
    stops.push(`${COLORS[tone][0]} ${at * 100}% ${(at + w) * 100}%`);
    at += w;
    if (at >= 0.5) middle ??= tone;
  }
  if (!stops.length) return undefined;
  if (at < 1) stops.push(`transparent ${at * 100}% 100%`);
  return {
    border: middle === 'manque' ? '2px solid var(--lien)' : undefined,
    background: `linear-gradient(to right, ${stops.join(', ')})`,
    color: middle ? COLORS[middle][1] : 'var(--encre)',
    // Un halo du même fond garde le nom lisible quand une autre couleur passe dessous.
    textShadow: middle && stops.length > 1 ? halo(COLORS[middle][0]) : undefined,
  };
}

/** Du vide au vert plein. Le texte devient blanc sur le seul palier assez foncé. */
const shadeStyle = (x: number) =>
  x <= 0
    ? undefined
    : {
        background: `color-mix(in srgb, var(--grille-forte) ${x >= 1 ? 100 : x * 70}%, var(--grille-vide))`,
        color: x >= 1 ? '#fff' : 'var(--encre)',
      };

const describe = (layers: RangeLayer[], cell: number): string => {
  const parts = layers
    .filter((l) => l.range[cell] > 0)
    .map((l) => (l.range[cell] < 1 ? `${l.label} ${pct(l.range[cell], 0)}` : l.label));
  return `${cellName(cell)} : ${parts.join(', ') || t('hors range')}`;
};

/** Grille 13 × 13 : paires sur la diagonale, assorties au-dessus, dépareillées en dessous. */
export function RangeGrid({
  layers,
  onPaint,
  isOn,
  selected,
  onSelect,
  describeCell,
  shade,
  note,
  label,
}: Props) {
  const styleOf = (c: number) => (shade ? shadeStyle(shade(c)) : cellStyle(layers, c));
  // Posé par la feuille de style : le nom lu à voix haute reste celui de la main.
  const noteOf = (c: number) => note?.(c) ?? undefined;
  const textOf = (c: number) => describeCell?.(c) ?? describe(layers, c);
  const interactive = Boolean(onPaint ?? onSelect);
  const [focus, setFocus] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const painting = useRef<boolean | null>(null);
  const cells = useMemo(() => Array.from({ length: CELLS }, (_, i) => i), []);
  const inRange = isOn ?? ((cell: number) => layers.some((l) => l.range[cell] > 0));

  if (!interactive)
    return (
      <div className="grille" role="img" aria-label={label}>
        {cells.map((c) => (
          <span key={c} style={styleOf(c)} title={textOf(c)} data-note={noteOf(c)}>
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
          data-note={noteOf(c)}
          tabIndex={c === focus ? 0 : -1}
          style={styleOf(c)}
          aria-label={textOf(c)}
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

/** Charte vue de loin, sans texte : elle annonce une grille, elle ne la remplace pas. */
export function RangePreview({ layers }: { layers: RangeLayer[] }) {
  return (
    <div className="grille grille-apercu" aria-hidden="true">
      {Array.from({ length: CELLS }, (_, c) => (
        <span key={c} style={cellStyle(layers, c)} />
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
