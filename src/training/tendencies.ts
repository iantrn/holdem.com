import type { ActionType } from '../domain/hand.ts';
import type { Question } from './question.ts';
import { MIN_SAMPLE, wilson, type Attempt } from './stats.ts';

/** Quatre façons de se tromper d'action. */
export const TENDENCIES = ['coucher', 'suivre', 'passif', 'agressif'] as const;
export type Tendency = (typeof TENDENCIES)[number];

/** `count` : fois où cette erreur était possible. `errors` : fois où elle a été commise. */
export interface TendencyTally {
  count: number;
  errors: number;
}

const strong = (a: ActionType | undefined) => a === 'bet' || a === 'raise';
const quiet = (a: ActionType | undefined) => a === 'check' || a === 'call';

/** Choix qui constituent chaque erreur dans cette question. Vide : la question ne la permet pas. */
export function traps(question: Question): Record<Tendency, number[]> {
  const { choices } = question;
  const best = choices.filter((c) => c.verdict === 'best').map((c) => c.action);
  const wrong = (is: (a: ActionType | undefined) => boolean) =>
    choices.flatMap((c, i) => (c.verdict === 'mistake' && is(c.action) ? [i] : []));
  return {
    coucher: wrong((a) => a === 'fold'),
    // Suivre là où il fallait relancer est de la passivité : ici, il fallait se coucher.
    suivre: best.includes('fold') ? wrong((a) => a === 'call') : [],
    passif: best.some(strong) ? wrong(quiet) : [],
    // Miser trop ou trop peu là où il fallait miser est une affaire de taille, pas d'action.
    agressif: best.some(strong) ? [] : wrong(strong),
  };
}

/**
 * Compte chaque erreur sur les occasions de la commettre. La question est reconstruite à partir de son
 * identifiant ; une réponse est ignorée si la question a disparu ou changé de verdict depuis.
 */
export function tendencies(
  attempts: readonly Attempt[],
  rebuild: (id: string) => Question | null,
): Record<Tendency, TendencyTally> {
  const out = Object.fromEntries(TENDENCIES.map((k) => [k, { count: 0, errors: 0 }])) as Record<
    Tendency,
    TendencyTally
  >;
  const known = new Map<string, Question | null>();
  for (const a of attempts) {
    if (a.kind !== 'spot' && a.kind !== 'preflop' && a.kind !== 'tapis-court') continue;
    let q = known.get(a.questionId);
    if (q === undefined) known.set(a.questionId, (q = rebuild(a.questionId)));
    if (q?.choices[a.choice]?.verdict !== a.verdict) continue;
    const possible = traps(q);
    for (const k of TENDENCIES) {
      if (!possible[k].length) continue;
      out[k].count++;
      if (possible[k].includes(a.choice)) out[k].errors++;
    }
  }
  return out;
}

/** Tendances dont tout l'intervalle dépasse la moyenne des quatre, la plus marquée d'abord. */
export function marked(all: Record<Tendency, TendencyTally>): Tendency[] {
  const list = TENDENCIES.map((k) => ({ key: k, ...all[k] }));
  const count = list.reduce((s, x) => s + x.count, 0);
  const average = list.reduce((s, x) => s + x.errors, 0) / Math.max(1, count);
  return list
    .filter((x) => x.count >= MIN_SAMPLE && wilson(x.errors, x.count).low > average)
    .sort((a, b) => b.errors / b.count - a.errors / a.count)
    .map((x) => x.key);
}
