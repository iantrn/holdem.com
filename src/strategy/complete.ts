import { cardsToString, fullDeck, type Card } from '../domain/cards.ts';
import type { HandState, Hole } from '../domain/hand.ts';
import { fromConfig, type HandSetup } from '../domain/record.ts';
import { shuffle, type Rng } from '../domain/rng.ts';
import { comboPicker } from './equity.ts';
import { opponentRange } from './opponents.ts';

const TRIES = 200;

/**
 * Donne des cartes aux places inconnues et finit le tableau, pour jouer la suite d'une situation.
 * Un adversaire encore en jeu reçoit une main tirée de sa range estimée ; les cartes connues restent.
 */
export function completeSetup(state: HandState, hero: number, rng: Rng): HandSetup {
  const { config, folded } = state;
  const own = config.holes[hero];
  if (!own) throw new Error('Les cartes du héros sont inconnues');
  const holes = [...config.holes];
  const used = new Set<Card>([...config.runout, ...holes.flatMap((h) => h ?? [])]);
  const free = (h: Hole) => !used.has(h[0]) && !used.has(h[1]);
  for (let seat = 0; seat < holes.length; seat++) {
    if (holes[seat] || folded[seat]) continue;
    const { combos } = opponentRange(state, seat, [...used]);
    const pickOne = combos.a.length ? comboPicker(combos) : null;
    let hole: Hole | null = null;
    for (let i = 0; pickOne && i < TRIES && !hole; i++) {
      const k = pickOne(rng);
      const candidate: Hole = [combos.a[k], combos.b[k]];
      if (free(candidate)) hole = candidate;
    }
    // Range vide ou bloquée : main au hasard parmi les cartes restantes.
    hole ??= shuffle(
      fullDeck().filter((c) => !used.has(c)),
      rng,
    ).slice(0, 2) as unknown as Hole;
    holes[seat] = hole;
    hole.forEach((c) => used.add(c));
  }
  const deck = shuffle(
    fullDeck().filter((c) => !used.has(c)),
    rng,
  );
  const board = [...config.runout, ...deck].slice(0, 5);
  return { ...fromConfig({ ...config, holes }), board: cardsToString(board) };
}
