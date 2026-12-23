import { RANKS, rankOf, suitOf, SUITS, type Card } from '../domain/cards.ts';
import { Category, categoryOf, evaluate, type HandValue } from '../domain/evaluator.ts';

const SYMBOLS = '♠♥♦♣';
/** Cartes écrites pour être lues : « A♠ K♦ ». */
export const cardsText = (cards: readonly Card[]): string =>
  cards.map((c) => RANKS[rankOf(c)] + SYMBOLS[suitOf(c)]).join(' ');

export interface Reach {
  /** Meilleure valeur de main dans cette catégorie, et deux cartes qui la donnent. */
  value: HandValue;
  hole: Card[];
  /** Nombre de combinaisons de deux cartes qui donnent cette catégorie. */
  count: number;
}

/** Essaie toutes les mains de deux cartes. L'indice est la catégorie ; vide si rien ne la donne. */
export function reachable(board: readonly Card[]): (Reach | undefined)[] {
  const out: (Reach | undefined)[] = new Array<undefined>(9).fill(undefined);
  const rest = Array.from({ length: 52 }, (_, c) => c).filter((c) => !board.includes(c));
  for (let i = rest.length - 1; i > 0; i--)
    for (let j = i - 1; j >= 0; j--) {
      const value = evaluate([rest[i], rest[j], ...board]);
      const seen = out[categoryOf(value)];
      if (!seen) out[categoryOf(value)] = { value, hole: [rest[i], rest[j]], count: 1 };
      else {
        seen.count++;
        if (value > seen.value) Object.assign(seen, { value, hole: [rest[i], rest[j]] });
      }
    }
  return out;
}

/** Trois rangs différents dans une même suite de cinq, l'as comptant aussi en bas. */
function nearStraight(cards: readonly Card[]): boolean {
  const ranks = new Set(cards.map(rankOf));
  for (let low = -1; low <= 8; low++) {
    let n = 0;
    for (let r = low; r < low + 5; r++) if (ranks.has(r < 0 ? 12 : r)) n++;
    if (n >= 3) return true;
  }
  return false;
}

/** Ce qui manque au tableau pour permettre cette catégorie, ou null s'il ne manque rien. */
export function missing(category: number, board: readonly Card[]): string | null {
  const suited = Array.from(SUITS, (_, s) => board.filter((c) => suitOf(c) === s)).find(
    (cards) => cards.length >= 3,
  );
  const paired = new Set(board.map(rankOf)).size < board.length;
  switch (category) {
    case Category.StraightFlush:
      if (!suited) return 'il faudrait trois cartes de la même couleur sur le tableau.';
      return nearStraight(suited)
        ? null
        : 'les cartes de la même couleur sont trop éloignées pour tenir dans une suite de cinq.';
    case Category.Quads:
    case Category.FullHouse:
      return paired ? null : 'il faudrait une paire sur le tableau.';
    case Category.Flush:
      return suited ? null : 'il faudrait trois cartes de la même couleur sur le tableau.';
    case Category.Straight:
      return nearStraight(board)
        ? null
        : 'aucun groupe de trois cartes du tableau ne tient dans une suite de cinq.';
    default:
      return null;
  }
}

/** Meilleure catégorie lue sur la forme du tableau, sans énumérer. */
export const bestCategory = (board: readonly Card[]): number =>
  [Category.StraightFlush, Category.Quads, Category.Flush, Category.Straight].find(
    (c) => missing(c, board) === null,
  ) ?? Category.Trips;
