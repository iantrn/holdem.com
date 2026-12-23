import { type Action, type Street } from '../domain/hand.ts';
import { replay, type HandRecord } from '../domain/record.ts';
import type { Concept, Verdict } from '../domain/scenario.ts';
import { advise, type Advice, type Line } from './advice.ts';

/** À augmenter quand les règles changent : une revue n'est comparable qu'à version égale. */
export const REVIEW_VERSION = 1;

export interface DecisionReview {
  /** Position dans la liste des actions de la main. */
  index: number;
  street: Street;
  played: Action;
  verdict: Verdict;
  why: string;
  /** Remarque sur la taille choisie, si elle s'écarte nettement de l'usage. */
  sizing: string | null;
  advice: Advice;
}

export interface Review {
  version: number;
  decisions: DecisionReview[];
  counts: Record<Verdict, number>;
  /** Thèmes des décisions à revoir, du plus fréquent au plus rare. */
  toWork: Concept[];
}

/** Compare la taille jouée à la taille habituelle. `off` : écart assez grand pour changer le jugement. */
function judgeSize(
  played: Action,
  line: Line,
  advice: Advice,
  bigBlind: number,
): { text: string; off: boolean } | null {
  if (!('to' in played) || !line.to) return null;
  const { pot, stack } = advice.facts;
  const ratio = played.to / line.to;
  const allIn = played.to >= stack;
  if (ratio >= 0.6 && ratio <= 1.6) return null;
  const fr = (x: number) =>
    `${String(Math.round((100 * x) / bigBlind) / 100).replace('.', ',')} bb`;
  if (ratio < 0.6)
    return {
      text: `Taille petite : ${fr(played.to)}, contre ${fr(line.to)} d’habitude. Les tirages paient à bon prix.`,
      off: false,
    };
  const off = advice.street === 'preflop' ? ratio > 2.5 : played.to > 2 * pot;
  return {
    text: `${allIn ? 'Tapis' : 'Taille forte'} : ${fr(played.to)}, contre ${fr(line.to)} d’habitude. Une taille plus grosse fait coucher davantage de mains que vous battez.`,
    off,
  };
}

/**
 * Relit chaque décision du héros. Même main, même revue : tout tirage au sort part de l'identifiant de
 * la décision. Le résultat du coup et les cartes adverses n'entrent pas dans le jugement.
 */
export function reviewHand(record: Pick<HandRecord, 'setup' | 'actions' | 'hero'>): Review {
  const { setup, actions, hero } = record;
  if (!setup.holes[hero]) throw new Error('Indiquez vos cartes pour obtenir une revue.');
  const states = replay(setup, actions);
  const decisions: DecisionReview[] = [];
  actions.forEach((played, index) => {
    const state = states[index];
    if (state.toAct !== hero) return;
    const advice = advise(state, { seed: `revue-${REVIEW_VERSION}-${index}`, samples: undefined });
    const line = advice.lines.find((l) => l.type === played.type);
    if (!line) return;
    const size = judgeSize(played, line, advice, setup.bigBlind);
    decisions.push({
      index,
      street: state.street,
      played,
      verdict: size?.off && line.verdict === 'best' ? 'ok' : line.verdict,
      why: line.why,
      sizing: size?.text ?? null,
      advice,
    });
  });
  const counts = { best: 0, ok: 0, mistake: 0 };
  const themes = new Map<Concept, number>();
  for (const d of decisions) {
    counts[d.verdict]++;
    if (d.verdict === 'mistake')
      for (const c of d.advice.concepts) themes.set(c, (themes.get(c) ?? 0) + 1);
  }
  return {
    version: REVIEW_VERSION,
    decisions,
    counts,
    toWork: [...themes].sort((a, b) => b[1] - a[1]).map(([c]) => c),
  };
}
