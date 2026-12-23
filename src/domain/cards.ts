/** Carte : entier de 0 à 51, `rang * 4 + couleur`. Rang 0 = deux, 12 = as. */
export type Card = number;

export const RANKS = '23456789TJQKA';
export const SUITS = 'shdc';
export const ACE = 12;

export const makeCard = (rank: number, suit: number): Card => rank * 4 + suit;
export const rankOf = (c: Card): number => c >> 2;
export const suitOf = (c: Card): number => c & 3;

export function isCard(c: unknown): c is Card {
  return typeof c === 'number' && Number.isInteger(c) && c >= 0 && c < 52;
}

export function cardToString(c: Card): string {
  if (!isCard(c)) throw new RangeError(`Carte invalide : ${String(c)}`);
  return RANKS[rankOf(c)] + SUITS[suitOf(c)];
}

export function parseCard(text: string): Card {
  const rank = text.length === 2 ? RANKS.indexOf(text[0].toUpperCase()) : -1;
  const suit = text.length === 2 ? SUITS.indexOf(text[1].toLowerCase()) : -1;
  if (rank < 0 || suit < 0) throw new RangeError(`Carte invalide : « ${text} »`);
  return makeCard(rank, suit);
}

/** Lit « AsKd », « As Kd » ou « As,Kd ». Refuse les doublons. */
export function parseCards(text: string): Card[] {
  const compact = text.replace(/[\s,]+/g, '');
  if (compact.length % 2) throw new RangeError(`Liste de cartes invalide : « ${text} »`);
  const cards = (compact.match(/../g) ?? []).map(parseCard);
  assertDistinct(cards);
  return cards;
}

export const cardsToString = (cards: readonly Card[]): string => cards.map(cardToString).join('');

export function assertDistinct(cards: readonly Card[]): void {
  if (new Set(cards).size !== cards.length)
    throw new RangeError('La même carte apparaît deux fois');
}

export const fullDeck = (): Card[] => Array.from({ length: 52 }, (_, i) => i);
