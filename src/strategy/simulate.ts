import { fullDeck } from '../domain/cards.ts';
import { applyAction, legalActions, startHand, type HandState, type Hole } from '../domain/hand.ts';
import { rngFrom, shuffle, type Rng } from '../domain/rng.ts';
import { BOTS, decide, type BotId } from './bots.ts';

/** Distribue une main complète. Blindes 0,5 et 1 bb. */
export function deal(stacks: readonly number[], button: number, rng: Rng): HandState {
  const deck = shuffle(fullDeck(), rng);
  const seats = stacks.length;
  return startHand({
    button,
    smallBlind: 50,
    bigBlind: 100,
    stacks,
    holes: stacks.map((_, i): Hole => [deck[2 * i], deck[2 * i + 1]]),
    runout: deck.slice(2 * seats, 2 * seats + 5),
  });
}

/** Une main entre bots, de la donne au résultat. */
export function playHand(
  players: readonly BotId[],
  options: { stack: number; button: number; seed: string },
): HandState {
  let s = deal(
    players.map(() => options.stack),
    options.button,
    rngFrom(`${options.seed} donne`),
  );
  const rng = rngFrom(`${options.seed} jeu`);
  while (s.status === 'betting') s = applyAction(s, decide(s, BOTS[players[s.toAct]], rng));
  return s;
}

/** Compteurs d'un profil. Les parts se lisent en divisant par le nombre d'occasions. */
export interface BotStats {
  hands: number;
  /** Mains où il met volontairement de l'argent avant le flop. */
  entered: number;
  raisedPreflop: number;
  /** Actions après le flop. */
  bets: number;
  calls: number;
  checks: number;
  /** Mises adverses affrontées après le flop, et abandons. */
  faced: number;
  folds: number;
  showdowns: number;
  sawFlop: number;
  /** Somme et somme des carrés du résultat par main, en bb. Mesure de simulation seulement. */
  net: number;
  net2: number;
}

export const emptyStats = (): BotStats => ({
  hands: 0,
  entered: 0,
  raisedPreflop: 0,
  bets: 0,
  calls: 0,
  checks: 0,
  faced: 0,
  folds: 0,
  showdowns: 0,
  sawFlop: 0,
  net: 0,
  net2: 0,
});

export function record(stats: BotStats, hand: HandState, seat: number): void {
  const own = hand.log.filter((e) => e.seat === seat);
  const before = own.filter((e) => e.street === 'preflop');
  stats.hands++;
  if (before.some((e) => e.type === 'call' || e.type === 'raise')) stats.entered++;
  if (before.some((e) => e.type === 'raise')) stats.raisedPreflop++;
  for (const e of own) {
    if (e.street === 'preflop') continue;
    if (e.type === 'bet' || e.type === 'raise') stats.bets++;
    else if (e.type === 'call') stats.calls++;
    else if (e.type === 'check') stats.checks++;
    if (e.toCall > 0) {
      stats.faced++;
      if (e.type === 'fold') stats.folds++;
    }
  }
  const foldedBefore = before.some((e) => e.type === 'fold');
  if (!foldedBefore && hand.log.some((e) => e.street !== 'preflop')) stats.sawFlop++;
  if (hand.result!.showdown && !hand.folded[seat]) stats.showdowns++;
  const net = hand.result!.net[seat] / hand.config.bigBlind;
  stats.net += net;
  stats.net2 += net * net;
}

/** Vérifie qu'une main finie est comptable. Lève une erreur sinon. */
export function audit(hand: HandState): void {
  const { config, result } = hand;
  if (hand.status !== 'complete' || !result) throw new Error('Main inachevée');
  if (legalActions(hand)) throw new Error('Action possible après la fin');
  if (result.net.reduce((a, b) => a + b, 0) !== 0) throw new Error('La somme n’est pas nulle');
  const pots = result.pots.reduce((a, p) => a + p.amount, 0) + (result.returned?.amount ?? 0);
  const paid = hand.contributed.reduce((a, b) => a + b, 0);
  if (pots !== paid || result.payouts.reduce((a, b) => a + b, 0) !== paid)
    throw new Error('Pots et mises ne concordent pas');
  hand.contributed.forEach((c, i) => {
    if (c < 0 || c > config.stacks[i] || !Number.isInteger(c)) throw new Error('Mise impossible');
    if (hand.stacks[i] !== config.stacks[i] - c) throw new Error('Tapis incohérent');
  });
}
