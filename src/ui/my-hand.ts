import { RANKS, rankOf, suitOf, type Card } from '../domain/cards.ts';
import { categoryOf, evaluate, tiebreakers } from '../domain/evaluator.ts';
import type { Hole } from '../domain/hand.ts';
import { describeHand, type Draw } from '../strategy/strength.ts';
import { t } from './i18n.ts';
import { DRAW_LABELS, rankName, suitName } from './labels.ts';

const [JACK, QUEEN, ACE] = [9, 10, 12];
const many = (r: number): string => rankName(r) + (r >= JACK && r < ACE ? 's' : '');
const of = (r: number): string => (r === ACE ? t('d’as') : t('de {x}', { x: many(r) }));
const to = (r: number): string =>
  r === ACE ? t('à l’as') : r === QUEEN ? t('à la dame') : t('au {x}', { x: rankName(r) });
const sign = (r: number): string => (RANKS[r] === 'T' ? '10' : RANKS[r]);
const capital = (s: string): string => s[0].toUpperCase() + s.slice(1);

const NAMES = [
  t('Carte haute'),
  t('Paire'),
  t('Double paire'),
  t('Brelan'),
  t('Quinte'),
  t('Couleur'),
  t('Full'),
  t('Carré'),
  t('Quinte flush'),
];

/** « avec une paire », pour annoncer qui gagne. */
export const withHand = (category: number): string =>
  t([3, 6, 7].includes(category) ? 'avec un {x}' : 'avec une {x}', {
    x: NAMES[category].toLowerCase(),
  });

/** « tirage couleur », en entier puis en abrégé. Le tirage différé, à deux cartes du but, n'en est pas un. */
function drawText(draws: readonly Draw[]): [string, string] | undefined {
  const flush = draws.includes('tirage-couleur');
  const gut = draws.includes('tirage-ventral');
  const straight = gut || draws.includes('tirage-quinte');
  if (flush && straight)
    return [gut ? t('tirages couleur et ventral') : t('tirages couleur et quinte'), t('2 tirages')];
  if (flush) return [DRAW_LABELS['tirage-couleur'], t('tir. couleur')];
  if (gut) return [DRAW_LABELS['tirage-ventral'], t('tir. ventral')];
  return straight ? [t('tirage quinte'), t('tir. quinte')] : undefined;
}

/** La combinaison et ses rangs, en entier puis en abrégé. */
function named(category: number, a: number, b: number, suit: number): [string, string] {
  const name = NAMES[category];
  const pair = `${sign(a)}-${sign(b)}`;
  switch (category) {
    case 0:
      return [t('Carte haute : {x}', { x: rankName(a) }), name];
    case 2:
      return [
        t('Double paire, {a} et {b}', { a: many(a), b: many(b) }),
        t('2 paires {x}', { x: pair }),
      ];
    case 4:
      return [`${name} ${to(a)}`, name];
    case 5:
      return [t('Couleur à {x}', { x: suitName(suit) }), name];
    case 6:
      return [t('Full aux {a} par les {b}', { a: many(a), b: many(b) }), `${name} ${pair}`];
    case 8:
      return [a === ACE ? t('Quinte flush royale') : `${name} ${to(a)}`, name];
    default:
      return [`${name} ${of(a)}`, `${name} ${sign(a)}`];
  }
}

/**
 * La main du joueur en clair : le texte entier, puis sa forme courte pour les écrans étroits.
 * Rien avant le flop. Une combinaison qui ne doit rien aux cartes du joueur est dite « sur le tableau ».
 */
export function myHand(hole: Hole, board: readonly Card[]): [string, string] | null {
  if (board.length < 3) return null;
  const all = [...hole, ...board];
  const value = evaluate(all);
  const category = categoryOf(value);
  const [a, b] = tiebreakers(value);
  const { draws, playsBoard } = describeHand(hole, board);
  // Rangs qui font la combinaison. Quinte et couleur prennent cinq cartes : le tableau seul ne les a qu'à la river.
  const parts = [[a], [a], [a, b], [a], [], [], [a, b], [a], []][category];
  const shared = playsBoard || (parts.length > 0 && !hole.some((c) => parts.includes(rankOf(c))));
  const suit = [0, 1, 2, 3].find((s) => all.filter((c) => suitOf(c) === s).length >= 5);
  const made = shared
    ? [t('{x} sur le tableau', { x: NAMES[category] }), t('Au tableau')]
    : named(category, a, b, suit ?? 0);
  // Une couleur ou mieux n'attend plus rien, même faite par le tableau.
  const more = category < 5 && drawText(draws);
  const form = (i: 0 | 1) =>
    !more ? made[i] : category === 0 ? capital(more[i]) : `${made[i]} · ${more[i]}`;
  return [form(0), form(1)];
}
