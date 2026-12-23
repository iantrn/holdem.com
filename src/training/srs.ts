import type { Verdict } from '../domain/scenario.ts';

/** Révision espacée à cinq paliers. Une question ratée entre au palier 0. */
export interface ReviewCard {
  questionId: string;
  box: number;
  due: number;
  lastAt: number;
}

export const INTERVAL_DAYS = [1, 3, 7, 16, 35];
const DAY = 86_400_000;

/**
 * Nouvel état après une réponse. null : la question sort des révisions.
 * Une réponse acceptable garde le palier : la question revient sans être punie.
 */
export function reviewAfter(
  card: ReviewCard | null,
  questionId: string,
  verdict: Verdict,
  at: number,
): ReviewCard | null {
  if (!card && verdict !== 'mistake') return null;
  // Répondre en avance ne fait pas progresser : seule une révision arrivée à échéance compte.
  if (card && verdict !== 'mistake' && at < card.due) return card;
  const box = verdict === 'mistake' ? 0 : verdict === 'best' ? card!.box + 1 : card!.box;
  if (box >= INTERVAL_DAYS.length) return null;
  return { questionId, box, due: at + INTERVAL_DAYS[box] * DAY, lastAt: at };
}
