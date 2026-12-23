import { legalActions, type Action, type HandState, type Street } from '../domain/hand.ts';
import { replay, type HandRecord } from '../domain/record.ts';
import type { Concept, Verdict } from '../domain/scenario.ts';
import { advise, type Advice, type Line } from './advice.ts';

/** À augmenter quand les règles changent : une revue n'est comparable qu'à version égale. */
export const REVIEW_VERSION = 2;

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

/** Graine du conseil pour une décision : l'avis guidé, le bilan et la revue tirent les mêmes cartes. */
export const adviceSeed = (index: number): string => `revue-${REVIEW_VERSION}-${index}`;

/**
 * Juge une action d'après le conseil donné au même moment. Sert à la revue et au jeu guidé, pour que
 * les deux disent toujours la même chose. La taille compte : une mise démesurée n'est pas recommandée.
 */
export function judge(
  state: HandState,
  played: Action,
  advice: Advice,
): Pick<DecisionReview, 'verdict' | 'why' | 'sizing'> | null {
  const line = advice.lines.find((l) => l.type === played.type);
  if (!line) return null;
  const size = judgeSize(state, played, line, advice);
  return {
    verdict: size?.off && line.verdict === 'best' ? 'ok' : line.verdict,
    why: line.why,
    sizing: size?.text ?? null,
  };
}

const SMALL: Record<Street, string> = {
  preflop: 'Les adversaires entrent à bon prix.',
  flop: 'Les tirages paient à bon prix.',
  turn: 'Les tirages paient à bon prix.',
  river: 'Vos bonnes mains gagnent moins.',
};

/** Compare la taille jouée à la taille habituelle. `off` : écart assez grand pour changer le jugement. */
function judgeSize(
  state: HandState,
  played: Action,
  line: Line,
  advice: Advice,
): { text: string; off: boolean } | null {
  if (!('to' in played) || !line.to) return null;
  const legal = legalActions(state);
  const { bigBlind } = state.config;
  const allIn = played.to === (legal?.bet ?? legal?.raise)?.max;
  const ratio = played.to / line.to;
  const fr = (x: number) =>
    `${String(Math.round((100 * x) / bigBlind) / 100).replace('.', ',')} bb`;
  if (advice.basis === 'solveur' && !allIn && ratio < 0.95)
    return {
      text: `${fr(played.to)} n’existe pas dans le jeu résolu, qui ne connaît que tapis ou fold.`,
      off: true,
    };
  if (ratio >= 0.6 && ratio <= 1.6) return null;
  if (ratio < 0.6)
    return {
      text: `Taille petite : ${fr(played.to)}, contre ${fr(line.to)} d’habitude. ${SMALL[advice.street]}`,
      off: ratio < 0.3,
    };
  const off = advice.street === 'preflop' ? ratio > 2.5 : played.to > 2 * advice.facts.pot;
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
    const advice = advise(state, { seed: adviceSeed(index) });
    const verdict = judge(state, played, advice);
    if (verdict) decisions.push({ index, street: state.street, played, ...verdict, advice });
  });
  return { version: REVIEW_VERSION, decisions, ...summarize(decisions) };
}

/** Décompte des verdicts et thèmes à travailler. */
export function summarize(decisions: readonly DecisionReview[]): Pick<Review, 'counts' | 'toWork'> {
  const counts = { best: 0, ok: 0, mistake: 0 };
  const themes = new Map<Concept, number>();
  for (const d of decisions) {
    counts[d.verdict]++;
    if (d.verdict === 'mistake')
      for (const c of d.advice.concepts) themes.set(c, (themes.get(c) ?? 0) + 1);
  }
  return {
    counts,
    toWork: [...themes].sort((a, b) => b[1] - a[1]).map(([c]) => c),
  };
}
