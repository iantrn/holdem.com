import { ACE, rankOf, suitOf, type Card } from '../domain/cards.ts';
import { categoryOf, evaluate } from '../domain/evaluator.ts';
import type { Hole } from '../domain/hand.ts';

/** Main faite, du plus faible au plus fort. L'ordre du tableau sert de comparaison. */
export const MADE_HANDS = [
  'rien',
  'as-haut',
  'petite-paire',
  'sous-paire',
  'deuxieme-paire',
  'top-paire',
  'surpaire',
  'deux-paires',
  'brelan',
  'brelan-servi',
  'quinte',
  'couleur',
  'full',
  'carre',
  'quinte-flush',
] as const;
export type MadeHand = (typeof MADE_HANDS)[number];
export const madeRank = (m: MadeHand): number => MADE_HANDS.indexOf(m);

export type Draw = 'tirage-couleur' | 'tirage-quinte' | 'tirage-ventral' | 'tirage-couleur-differe';

export interface HandStrength {
  made: MadeHand;
  draws: Draw[];
  /** Vrai si la main vaut exactement le tableau : les cartes privées ne servent pas. */
  playsBoard: boolean;
}

const countRanks = (cards: readonly Card[]): number[] => {
  const n = new Array<number>(13).fill(0);
  for (const c of cards) n[rankOf(c)]++;
  return n;
};

/** Décrit ce que les cartes privées apportent au tableau (3 à 5 cartes). */
export function describeHand(hole: Hole, board: readonly Card[]): HandStrength {
  const all = [...hole, ...board];
  const value = evaluate(all);
  const playsBoard = board.length === 5 && evaluate(board) === value;
  const made = playsBoard ? highOnly(hole, board) : madeHand(hole, board, categoryOf(value));
  return { made, playsBoard, draws: board.length < 5 ? findDraws(hole, board, made) : [] };
}

const highOnly = (hole: Hole, board: readonly Card[]): MadeHand =>
  hole.some((c) => rankOf(c) === ACE) && !board.some((c) => rankOf(c) === ACE) ? 'as-haut' : 'rien';

function madeHand(hole: Hole, board: readonly Card[], category: number): MadeHand {
  const onBoard = countRanks(board);
  const boardRanks = onBoard
    .map((n, r) => (n ? r : -1))
    .filter((r) => r >= 0)
    .reverse();
  const [x, y] = [rankOf(hole[0]), rankOf(hole[1])];
  const pocket = x === y;
  switch (category) {
    case 8:
      return 'quinte-flush';
    case 7:
      return onBoard.includes(4) ? highOnly(hole, board) : 'carre';
    case 6:
      return 'full';
    case 5:
      return 'couleur';
    case 4:
      return 'quinte';
    case 3:
      if (onBoard.includes(3)) return highOnly(hole, board);
      return pocket ? 'brelan-servi' : 'brelan';
    default: {
      if (pocket) {
        const above = boardRanks.filter((r) => r > x).length;
        return above === 0 ? 'surpaire' : above === 1 ? 'sous-paire' : 'petite-paire';
      }
      const hits = [x, y].filter((r) => onBoard[r] > 0);
      if (hits.length === 2) return 'deux-paires';
      if (!hits.length) return highOnly(hole, board);
      const place = boardRanks.indexOf(hits[0]);
      return place === 0 ? 'top-paire' : place === 1 ? 'deuxieme-paire' : 'petite-paire';
    }
  }
}

const hasStraight = (mask: number): boolean => {
  for (let h = 12; h >= 4; h--) if (((mask >> (h - 4)) & 31) === 31) return true;
  return (mask & 0b1000000001111) === 0b1000000001111;
};
const rankMask = (cards: readonly Card[]): number =>
  cards.reduce((m, c) => m | (1 << rankOf(c)), 0);

/** Rangs qui complètent une quinte grâce aux cartes privées. */
export function straightOuts(hole: Hole, board: readonly Card[]): number[] {
  const all = rankMask([...hole, ...board]);
  const boardOnly = rankMask(board);
  if (hasStraight(all)) return [];
  return Array.from({ length: 13 }, (_, r) => r).filter(
    (r) => !(all & (1 << r)) && hasStraight(all | (1 << r)) && !hasStraight(boardOnly | (1 << r)),
  );
}

function findDraws(hole: Hole, board: readonly Card[], made: MadeHand): Draw[] {
  if (madeRank(made) >= madeRank('couleur')) return [];
  const draws: Draw[] = [];
  const suits = [0, 1, 2, 3].map((s) => ({
    own: hole.filter((c) => suitOf(c) === s).length,
    total: [...hole, ...board].filter((c) => suitOf(c) === s).length,
  }));
  if (suits.some((s) => s.own && s.total === 4)) draws.push('tirage-couleur');
  else if (board.length === 3 && suits.some((s) => s.own === 2 && s.total === 3))
    draws.push('tirage-couleur-differe');
  if (madeRank(made) < madeRank('quinte')) {
    const outs = straightOuts(hole, board).length;
    if (outs >= 2) draws.push('tirage-quinte');
    else if (outs === 1) draws.push('tirage-ventral');
  }
  return draws;
}

export interface OutGroup {
  made: MadeHand;
  cards: Card[];
}

/** Cartes non vues qui améliorent la main faite, groupées par résultat, du plus fort au plus faible. */
export function improvingCards(hole: Hole, board: readonly Card[]): OutGroup[] {
  if (board.length < 3 || board.length > 4) return [];
  const now = madeRank(describeHand(hole, board).made);
  const seen = new Set([...hole, ...board]);
  const groups = new Map<MadeHand, Card[]>();
  for (let c = 0; c < 52; c++) {
    if (seen.has(c)) continue;
    const { made } = describeHand(hole, [...board, c]);
    if (madeRank(made) > now && madeRank(made) >= madeRank('petite-paire'))
      groups.set(made, [...(groups.get(made) ?? []), c]);
  }
  return [...groups]
    .map(([made, cards]) => ({ made, cards }))
    .sort((a, b) => madeRank(b.made) - madeRank(a.made));
}

/** Cartes qui font passer la main devant une main adverse connue (ou à égalité si elle était derrière). */
export function winningOuts(hole: Hole, rival: Hole, board: readonly Card[]): Card[] {
  const seen = new Set([...hole, ...rival, ...board]);
  const lead = (b: readonly Card[]) =>
    Math.sign(evaluate([...hole, ...b]) - evaluate([...rival, ...b]));
  const now = lead(board);
  if (now > 0) return [];
  return Array.from({ length: 52 }, (_, c) => c).filter(
    (c) => !seen.has(c) && lead([...board, c]) > now,
  );
}

export interface Texture {
  suits: 'monocolore' | 'bicolore' | 'tricolore';
  paired: boolean;
  /** Rang le plus haut. */
  high: number;
  /** Paires de rangs à deux crans ou moins : mesure des quintes possibles. */
  links: number;
  kind: 'seche' | 'intermediaire' | 'dynamique';
}

/** Texture du flop (les cartes suivantes sont ignorées). */
export function flopTexture(board: readonly Card[]): Texture {
  const flop = board.slice(0, 3);
  if (flop.length < 3) throw new RangeError('Il faut un flop');
  const suits = new Set(flop.map(suitOf)).size;
  const ranks = [...new Set(flop.map(rankOf))].sort((a, b) => b - a);
  let links = 0;
  for (let i = 0; i < ranks.length; i++)
    for (let j = i + 1; j < ranks.length; j++) if (ranks[i] - ranks[j] <= 2) links++;
  const score = links + (suits === 1 ? 2 : suits === 2 ? 1 : 0);
  return {
    suits: suits === 1 ? 'monocolore' : suits === 2 ? 'bicolore' : 'tricolore',
    paired: ranks.length < 3,
    high: ranks[0],
    links,
    kind: score === 0 ? 'seche' : score <= 2 ? 'intermediaire' : 'dynamique',
  };
}
