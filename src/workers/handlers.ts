import { parseCards } from '../domain/cards.ts';
import { computeEquity } from '../strategy/equity.ts';
import { parseHolding } from '../strategy/ranges.ts';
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
  review: reviewHand,
};
