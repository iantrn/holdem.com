import { parseCards, RANKS, type Card } from '../domain/cards.ts';

/**
 * Range : poids de 0 à 1 pour les 169 mains de départ, rangées dans la grille 13 × 13
 * (as en haut à gauche, assorties au-dessus de la diagonale, dépareillées en dessous).
 */
export type Range = readonly number[];

export const CELLS = 169;
export const emptyRange = (): number[] => new Array<number>(CELLS).fill(0);
export const fullRange = (): number[] => new Array<number>(CELLS).fill(1);

/** Index de grille d'une main donnée par ses rangs (0 = deux). */
export function cellIndex(high: number, low: number, suited: boolean): number {
  const [h, l] = high >= low ? [high, low] : [low, high];
  return suited ? (12 - h) * 13 + (12 - l) : (12 - l) * 13 + (12 - h);
}

export function cellInfo(index: number): { high: number; low: number; suited: boolean } {
  const row = 12 - Math.floor(index / 13);
  const col = 12 - (index % 13);
  return row >= col
    ? { high: row, low: col, suited: row !== col }
    : { high: col, low: row, suited: false };
}

export function cellName(index: number): string {
  const { high, low, suited } = cellInfo(index);
  return RANKS[high] + RANKS[low] + (high === low ? '' : suited ? 's' : 'o');
}

export function cellOfCards(a: Card, b: Card): number {
  return cellIndex(a >> 2, b >> 2, (a & 3) === (b & 3) && a >> 2 !== b >> 2);
}

/** Nombre de combinaisons d'une case : 6 pour une paire, 4 assortie, 12 dépareillée. */
export function cellCombos(index: number): number {
  const { high, low, suited } = cellInfo(index);
  return high === low ? 6 : suited ? 4 : 12;
}

export class RangeSyntaxError extends Error {
  override name = 'RangeSyntaxError';
}

const HAND = /^([2-9TJQKA])([2-9TJQKA])([so]?)$/;

function readHand(text: string): { high: number; low: number; kinds: boolean[] } {
  const m = HAND.exec(text);
  if (!m) throw new RangeSyntaxError(`Main non reconnue : « ${text} »`);
  const [x, y] = [RANKS.indexOf(m[1]), RANKS.indexOf(m[2])];
  if (x === y && m[3])
    throw new RangeSyntaxError(`Une paire n'est ni assortie ni dépareillée : « ${text} »`);
  return {
    high: Math.max(x, y),
    low: Math.min(x, y),
    kinds: x === y ? [false] : m[3] === 's' ? [true] : m[3] === 'o' ? [false] : [true, false],
  };
}

/**
 * Syntaxe : `22+`, `77-99`, `ATs+`, `A5s-A2s`, `KQo`, `AK` (assortie et dépareillée), `T9s-65s`
 * (même écart), `random`. Poids facultatif : `AKo:0.5`. Séparateurs : virgule ou espace.
 * `+` augmente la petite carte : `T8s+` = T8s et T9s.
 */
export function parseRange(text: string): number[] {
  if (text.length > 5000) throw new RangeSyntaxError('Texte trop long : 5 000 caractères au plus.');
  const range = emptyRange();
  const normal = text
    .replace(/[♠♥♦♣]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/ ?- ?/g, '-');
  for (const token of normal.split(/[\s,;]+/).filter(Boolean)) {
    const [body, weightText, extra] = token.split(':');
    const weight = weightText === undefined ? 1 : Number(weightText);
    if (extra !== undefined || weightText === '' || !(weight >= 0 && weight <= 1))
      throw new RangeSyntaxError(`Poids invalide (entre 0 et 1) : « ${token} »`);
    if (/^(random|100%)$/i.test(body)) {
      range.fill(weight);
      continue;
    }
    // Après le poids mis à part : « 0.105 » contient aussi un 10.
    const spec = body
      .replace(/10/g, 'T')
      .replace(/[akqjt]/g, (c) => c.toUpperCase())
      .replace(/[SO]/g, (c) => c.toLowerCase());
    for (const cell of expandToken(spec, token)) range[cell] = weight;
  }
  return range;
}

function expandToken(spec: string, token: string): number[] {
  const cells: number[] = [];
  const add = (h: number, l: number, kinds: boolean[]) => {
    for (const suited of kinds) cells.push(cellIndex(h, l, suited));
  };
  if (spec.endsWith('+')) {
    const { high, low, kinds } = readHand(spec.slice(0, -1));
    if (high === low) for (let r = high; r <= 12; r++) add(r, r, kinds);
    else for (let l = low; l < high; l++) add(high, l, kinds);
    return cells;
  }
  const parts = spec.split('-');
  if (parts.length > 2) throw new RangeSyntaxError(`Main non reconnue : « ${token} »`);
  const a = readHand(parts[0]);
  if (parts.length === 1) {
    add(a.high, a.low, a.kinds);
    return cells;
  }
  const b = readHand(parts[1]);
  if (a.kinds.join() !== b.kinds.join())
    throw new RangeSyntaxError(`Intervalle incohérent : « ${token} »`);
  const pairs = a.high === a.low && b.high === b.low;
  if (!pairs && a.high === b.high) {
    for (let l = Math.min(a.low, b.low); l <= Math.max(a.low, b.low); l++) add(a.high, l, a.kinds);
  } else if (a.high - a.low === b.high - b.low) {
    const gap = a.high - a.low;
    for (let h = Math.min(a.high, b.high); h <= Math.max(a.high, b.high); h++)
      add(h, h - gap, a.kinds);
  } else throw new RangeSyntaxError(`Intervalle incohérent : « ${token} »`);
  return cells;
}

/** Écriture compacte, relue à l'identique par parseRange. */
export function formatRange(range: Range): string {
  const out: string[] = [];
  const emit = (cells: number[], openEnded: boolean) => {
    // `cells` va de la main la plus forte à la plus faible ; on regroupe les suites de même poids.
    let i = 0;
    while (i < cells.length) {
      const w = range[cells[i]];
      let j = i;
      while (j + 1 < cells.length && range[cells[j + 1]] === w) j++;
      if (w > 0) {
        const [first, last] = [cellName(cells[i]), cellName(cells[j])];
        const name = i === j ? first : i === 0 && openEnded ? `${last}+` : `${first}-${last}`;
        out.push(name + (w === 1 ? '' : `:${Number(w.toFixed(3))}`));
      }
      i = j + 1;
    }
  };
  const ranks = Array.from({ length: 13 }, (_, i) => 12 - i);
  emit(
    ranks.map((r) => cellIndex(r, r, false)),
    true,
  );
  for (const suited of [true, false])
    for (const h of ranks)
      emit(
        ranks.filter((l) => l < h).map((l) => cellIndex(h, l, suited)),
        true,
      );
  return out.join(', ');
}

/** Combinaisons concrètes et pondérées. */
export interface Combos {
  a: Uint8Array;
  b: Uint8Array;
  weight: Float64Array;
}

function makeCombos(list: [Card, Card, number][]): Combos {
  return {
    a: Uint8Array.from(list, (x) => x[0]),
    b: Uint8Array.from(list, (x) => x[1]),
    weight: Float64Array.from(list, (x) => x[2]),
  };
}

export function expandRange(range: Range, dead: readonly Card[] = []): Combos {
  const blocked = new Set(dead);
  const list: [Card, Card, number][] = [];
  for (let x = 0; x < 52; x++) {
    if (blocked.has(x)) continue;
    for (let y = x + 1; y < 52; y++) {
      if (blocked.has(y)) continue;
      const w = range[cellOfCards(x, y)];
      if (w > 0) list.push([x, y, w]);
    }
  }
  return makeCombos(list);
}

export const singleCombo = (a: Card, b: Card): Combos => makeCombos([[a, b, 1]]);

const SPECIFIC = /^([2-9TJQKA][shdc][2-9TJQKA][shdc])(?::([\d.]+))?$/i;

/**
 * Range avec combinaisons précises : `AKs, 77+, AhKh, Td9d:0.5`. Une combinaison précise remplace
 * le poids donné par sa case. Une main unique est donc une range d'une combinaison.
 */
export function parseHolding(text: string, dead: readonly Card[] = []): Combos {
  const classes: string[] = [];
  const specific = new Map<string, number>();
  const compact = text
    .trim()
    .replace(/^(\w{2})\s+(\w{2})$/, (whole, a: string, b: string) =>
      SPECIFIC.test(a + b) ? a + b : whole,
    );
  for (const token of compact.split(/[\s,;]+/).filter(Boolean)) {
    const m = SPECIFIC.exec(token);
    if (!m) {
      classes.push(token);
      continue;
    }
    const weight = m[2] === undefined ? 1 : Number(m[2]);
    if (!(weight >= 0 && weight <= 1)) throw new RangeSyntaxError(`Poids invalide : « ${token} »`);
    const cards = parseCards(m[1]);
    if (cards.some((c) => dead.includes(c)))
      throw new RangeSyntaxError(`Carte déjà utilisée : « ${token} »`);
    specific.set([...cards].sort((x, y) => x - y).join(), weight);
  }
  const range = expandRange(parseRange(classes.join(' ')), dead);
  const list: [Card, Card, number][] = [];
  range.a.forEach((a, i) => {
    if (!specific.has(`${a},${range.b[i]}`)) list.push([a, range.b[i], range.weight[i]]);
  });
  for (const [key, weight] of specific) {
    const [a, b] = key.split(',').map(Number);
    if (weight > 0) list.push([a, b, weight]);
  }
  if (!list.length) throw new RangeSyntaxError('Range vide');
  return makeCombos(list);
}

/** Nombre pondéré de combinaisons, cartes mortes retirées. */
export const countCombos = (range: Range, dead: readonly Card[] = []): number =>
  expandRange(range, dead).weight.reduce((s, w) => s + w, 0);

/** Part des 1 326 mains de départ. */
export const rangeShare = (range: Range): number =>
  range.reduce((s, w, i) => s + w * cellCombos(i), 0) / 1326;
