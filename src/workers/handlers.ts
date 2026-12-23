import { parseCards } from '../domain/cards.ts';
import { computeEquity } from '../strategy/equity.ts';
import { parseHolding } from '../strategy/ranges.ts';
import { replay } from '../domain/record.ts';
import { rngFrom } from '../domain/rng.ts';
import { advise } from '../strategy/advice.ts';
import { BOTS, decide } from '../strategy/bots.ts';
import { completeSetup } from '../strategy/complete.ts';
import { reviewHand } from '../strategy/review.ts';
import type { EquityJob, Handlers } from './protocol.ts';

/** Les cartes connues (tableau et mains précises) sont retirées des ranges adverses. */
export function runEquity(job: EquityJob) {
  const board = parseCards(job.board);
  const alone = job.hands.map((h) => parseHolding(h, board));
  const players = alone.map((own, i) => {
    if (own.a.length === 1) return own;
    const dead = alone.flatMap((c, j) => (j !== i && c.a.length === 1 ? [c.a[0], c.b[0]] : []));
    // Une combinaison précise bloquée est retirée par le calcul, une case l'est ici.
    try {
      return parseHolding(job.hands[i], [...board, ...dead]);
    } catch {
      return own;
    }
  });
  return computeEquity({
    players,
    board,
    samples: job.samples,
    seed: job.seed,
    method: job.method,
  });
}

export const handlers: Handlers = {
  equity: runEquity,
  bot: ({ setup, actions, bot, seed }) =>
    decide(replay(setup, actions).at(-1)!, BOTS[bot], rngFrom(seed)),
  advice: ({ setup, actions, seed }) => advise(replay(setup, actions).at(-1)!, { seed }),
  complete: ({ setup, actions, hero, seed }) =>
    completeSetup(replay(setup, actions).at(-1)!, hero, rngFrom(seed)),
  review: reviewHand,
};
