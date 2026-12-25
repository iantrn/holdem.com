import type { Card } from '../domain/cards.ts';
import { evaluateMasks } from '../domain/evaluator.ts';
import { rngFrom, type Rng } from '../domain/rng.ts';
import type { Combos } from './ranges.ts';

export interface EquityResult {
  method: 'exact' | 'sampled';
  /** Part moyenne du pot par joueur, somme égale à 1. */
  equity: number[];
  /** Probabilité de gagner seul. */
  win: number[];
  /** Probabilité de partager. */
  tie: number[];
  /** Demi-largeur de l'intervalle à 95 %. Zéro si exact. */
  margin: number[];
  /** Tirages effectués, ou situations énumérées. */
  trials: number;
}

export interface EquityRequest {
  players: Combos[];
  board: readonly Card[];
  /** Tirages si l'énumération complète est trop longue. */
  samples?: number | undefined;
  seed?: string | undefined;
  /** Force une méthode. Par défaut : exacte si son coût reste sous EXACT_LIMIT. */
  method?: 'exact' | 'sampled' | undefined;
}

/** Comparaisons au-delà desquelles on échantillonne. Voir `npm run bench`. */
export const EXACT_LIMIT = 60_000_000;
export const DEFAULT_SAMPLES = 200_000;

const choose = (n: number, k: number): number => {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
};

/** Cartes certaines : celles des joueurs dont la main est connue. */
function fixedCards(players: Combos[]): Card[] {
  return players.filter((p) => p.a.length === 1).flatMap((p) => [p.a[0], p.b[0]]);
}

export function exactCost({ players, board }: Pick<EquityRequest, 'players' | 'board'>): number {
  const unseen = 52 - board.length - fixedCards(players).length;
  const tuples = players.reduce((n, p) => n * p.a.length, 1);
  const combos = players.reduce((n, p) => n + p.a.length, 0);
  // Une évaluation coûte à peu près six comparaisons.
  return choose(unseen, 5 - board.length) * (tuples + 6 * combos);
}

export function computeEquity(request: EquityRequest): EquityResult {
  const { players, board } = request;
  if (players.length < 2 || players.length > 6) throw new RangeError('Il faut 2 à 6 joueurs');
  if (![0, 3, 4, 5].includes(board.length))
    throw new RangeError('Le tableau compte 0, 3, 4 ou 5 cartes');
  if (players.some((p) => !p.a.length)) throw new RangeError('Range vide');
  const method = request.method ?? (exactCost(request) <= EXACT_LIMIT ? 'exact' : 'sampled');
  return method === 'exact'
    ? enumerate(players, board)
    : sample(players, board, request.samples ?? DEFAULT_SAMPLES, rngFrom(request.seed ?? 'equity'));
}

const NO_HAND = -1;
const INCOMPATIBLE = 'Ces mains sont incompatibles entre elles';

function enumerate(players: Combos[], board: readonly Card[]): EquityResult {
  const n = players.length;
  const used = new Uint8Array(52);
  const m = new Int32Array(4);
  const put = (c: Card) => {
    used[c] = 1;
    m[c & 3] |= 1 << (c >> 2);
  };
  const take = (c: Card) => {
    used[c] = 0;
    m[c & 3] &= ~(1 << (c >> 2));
  };
  board.forEach(put);
  // Les cartes certaines ne peuvent pas sortir au tableau.
  const fixed = new Set(fixedCards(players));
  const deck = Array.from({ length: 52 }, (_, i) => i).filter((c) => !used[c] && !fixed.has(c));

  const values = players.map((p) => new Int32Array(p.a.length));
  const share = new Float64Array(n);
  const win = new Float64Array(n);
  const tie = new Float64Array(n);
  let total = 0;
  let trials = 0;

  const evaluateAll = () => {
    for (let p = 0; p < n; p++) {
      const { a, b } = players[p];
      const v = values[p];
      for (let i = 0; i < a.length; i++) {
        const x = a[i];
        const y = b[i];
        if (used[x] | used[y]) {
          v[i] = NO_HAND;
          continue;
        }
        const bx = 1 << (x >> 2);
        const by = 1 << (y >> 2);
        m[x & 3] |= bx;
        m[y & 3] |= by;
        v[i] = evaluateMasks(m[0], m[1], m[2], m[3]);
        m[x & 3] &= ~bx;
        m[y & 3] &= ~by;
      }
    }
  };

  const showdownTwo = () => {
    const [p, q] = players;
    const [vp, vq] = values;
    for (let i = 0; i < vp.length; i++) {
      const vi = vp[i];
      if (vi < 0) continue;
      const x = p.a[i];
      const y = p.b[i];
      const wi = p.weight[i];
      let w = 0;
      let t = 0;
      let l = 0;
      for (let j = 0; j < vq.length; j++) {
        const vj = vq[j];
        if (vj < 0) continue;
        const a = q.a[j];
        const b = q.b[j];
        if (a === x || a === y || b === x || b === y) continue;
        trials++;
        if (vi > vj) w += q.weight[j];
        else if (vi < vj) l += q.weight[j];
        else t += q.weight[j];
      }
      win[0] += wi * w;
      win[1] += wi * l;
      tie[0] += wi * t;
      tie[1] += wi * t;
      share[0] += wi * (w + t / 2);
      share[1] += wi * (l + t / 2);
      total += wi * (w + t + l);
    }
  };

  const chosen = new Int32Array(n);
  const showdownMany = (p: number, weight: number) => {
    if (p === n) {
      let best = 0;
      let count = 0;
      for (let k = 0; k < n; k++) {
        const v = values[k][chosen[k]];
        if (v > best || !count) {
          best = v;
          count = 1;
        } else if (v === best) count++;
      }
      for (let k = 0; k < n; k++) {
        if (values[k][chosen[k]] !== best) continue;
        share[k] += weight / count;
        if (count === 1) win[k] += weight;
        else tie[k] += weight;
      }
      total += weight;
      trials++;
      return;
    }
    const { a, b, weight: w } = players[p];
    for (let i = 0; i < a.length; i++) {
      if (values[p][i] < 0) continue;
      const x = a[i];
      const y = b[i];
      if (used[x] | used[y]) continue;
      used[x] = used[y] = 1;
      chosen[p] = i;
      showdownMany(p + 1, weight * w[i]);
      used[x] = used[y] = 0;
    }
  };

  const deal = (start: number, left: number) => {
    if (!left) {
      evaluateAll();
      if (n === 2) showdownTwo();
      else showdownMany(0, 1);
      return;
    }
    for (let i = start; i <= deck.length - left; i++) {
      put(deck[i]);
      deal(i + 1, left - 1);
      take(deck[i]);
    }
  };
  deal(0, 5 - board.length);
  if (!total) throw new RangeError(INCOMPATIBLE);
  const ratio = (xs: Float64Array) => Array.from(xs, (x) => x / total);
  return {
    method: 'exact',
    equity: ratio(share),
    win: ratio(win),
    tie: ratio(tie),
    margin: new Array<number>(n).fill(0),
    trials,
  };
}

/** Tire une combinaison selon les poids. */
export function comboPicker(c: Combos): (rng: Rng) => number {
  const n = c.weight.length;
  const cumulative = new Float64Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) cumulative[i] = sum += c.weight[i];
  return (rng) => {
    const x = rng.next() * sum;
    let low = 0;
    let high = n - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (cumulative[mid] > x) high = mid;
      else low = mid + 1;
    }
    return low;
  };
}

function sample(
  players: Combos[],
  board: readonly Card[],
  samples: number,
  rng: Rng,
): EquityResult {
  const n = players.length;
  const pickers = players.map(comboPicker);
  const used = new Uint8Array(52);
  for (const c of board) used[c] = 1;
  const base = new Int32Array(4);
  for (const c of board) base[c & 3] |= 1 << (c >> 2);
  const m = new Int32Array(4);
  const hands = new Int32Array(2 * n);
  const values = new Int32Array(n);
  const drawn = new Int32Array(5);
  const sum = new Float64Array(n);
  const squares = new Float64Array(n);
  const win = new Float64Array(n);
  const tie = new Float64Array(n);
  const missing = 5 - board.length;
  let trials = 0;
  let rejected = 0;

  while (trials < samples) {
    // Tirage indépendant puis rejet des collisions : la loi jointe reste celle des poids.
    let dealt = 0;
    for (; dealt < n; dealt++) {
      const i = pickers[dealt](rng);
      const a = players[dealt].a[i];
      const b = players[dealt].b[i];
      if (used[a] | used[b]) break;
      used[a] = used[b] = 1;
      hands[2 * dealt] = a;
      hands[2 * dealt + 1] = b;
    }
    if (dealt === n) {
      m.set(base);
      for (let k = 0; k < missing;) {
        const c = rng.int(52);
        if (used[c]) continue;
        used[c] = 1;
        m[c & 3] |= 1 << (c >> 2);
        drawn[k++] = c;
      }
      let best = -1;
      let count = 0;
      for (let p = 0; p < n; p++) {
        const x = hands[2 * p];
        const y = hands[2 * p + 1];
        const bx = 1 << (x >> 2);
        const by = 1 << (y >> 2);
        m[x & 3] |= bx;
        m[y & 3] |= by;
        const v = evaluateMasks(m[0], m[1], m[2], m[3]);
        m[x & 3] &= ~bx;
        m[y & 3] &= ~by;
        values[p] = v;
        if (v > best) {
          best = v;
          count = 1;
        } else if (v === best) count++;
      }
      for (let p = 0; p < n; p++) {
        if (values[p] !== best) continue;
        sum[p] += 1 / count;
        squares[p] += 1 / (count * count);
        if (count === 1) win[p]++;
        else tie[p]++;
      }
      for (let k = 0; k < missing; k++) used[drawn[k]] = 0;
      trials++;
    } else if (++rejected > 1_000_000) {
      // Mains presque toujours en conflit : garder les tirages réussis, s'il y en a assez pour une estimation.
      if (trials < 100) throw new RangeError(INCOMPATIBLE);
      break;
    }
    for (let p = 0; p < dealt; p++) used[hands[2 * p]] = used[hands[2 * p + 1]] = 0;
  }
  const mean = Array.from(sum, (s) => s / trials);
  return {
    method: 'sampled',
    equity: mean,
    win: Array.from(win, (x) => x / trials),
    tie: Array.from(tie, (x) => x / trials),
    margin: mean.map((x, p) => 1.96 * Math.sqrt(Math.max(0, squares[p] / trials - x * x) / trials)),
    trials,
  };
}
