import {
  legalActions,
  potTotal,
  viewFor,
  visibleBoard,
  type Action,
  type HandState,
  type Hole,
} from '../domain/hand.ts';
import { replay, type HandSetup } from '../domain/record.ts';
import type { Rng } from '../domain/rng.ts';
import type { Concept, Verdict } from '../domain/scenario.ts';
import { GAIN_ERROR, PREFLOP_SPOTS } from './preflop-solver.ts';
import { comboIndex, type Answer, type Situation } from './situation.ts';
import type { SolverMove } from './solver.ts';
import { describeHand } from './strength.ts';

/**
 * Coup à deux contre le solveur de table : son choix, puis la note de chaque décision du joueur. Le solveur
 * reçoit la situation, jamais des cartes ; la main du bot ne sert qu'à lire sa ligne dans la réponse.
 */

/** Tapis pour lesquels le coup d'avant le flop est résolu, en grosses blindes. */
export const DUEL_STACKS: number[] = PREFLOP_SPOTS.filter((s) => s.group === 'tete-a-tete').map(
  (s) => s.stack / 100,
);

export interface AskOptions {
  /** Actions déjà jouées après cette décision, sur la même rue : l'arbre contiendra leurs tailles. */
  ahead?: SolverMove[];
  /** Main à chiffrer même si la stratégie ne l'amène jamais ici. Réservé à la relecture. */
  seen?: { seat: number; combo: number };
}
export type Ask = (s: Situation, options?: AskOptions) => Promise<{ answer: Answer | null }>;

const toMove = (e: { type: Action['type']; to?: number }): SolverMove =>
  e.type === 'bet' || e.type === 'raise' ? { type: 'bet', to: e.to! } : { type: e.type };

/** Ce que tout le monde voit du coup. */
export function situationOf(s: HandState): Situation {
  const { button, smallBlind, bigBlind, stacks } = s.config;
  return {
    format: 'cash',
    setup: {
      button,
      stacks: [...stacks],
      small: smallBlind,
      big: bigBlind,
      ante: 0,
      bigAnte: 0,
      straddles: [],
      dead: 0,
      rake: { rate: 0, cap: 0, noFlopNoDrop: true },
    },
    prizes: null,
    board: [...visibleBoard(s)],
    acts: s.log.map(toMove),
  };
}

/** Action du solveur dans les termes de la main, ramenée à ce qui est permis. */
export function toAction(move: SolverMove, s: HandState): Action {
  const legal = legalActions(s)!;
  const range = legal.bet ?? legal.raise;
  if (move.type === 'bet' && range) {
    const to = Math.max(range.min, Math.min(range.max, Math.round(move.to)));
    return { type: legal.bet ? 'bet' : 'raise', to };
  }
  if (legal.canCheck) return { type: 'check' };
  return { type: move.type === 'fold' || move.type === 'check' ? 'fold' : 'call' };
}

/** Part d'une main sous laquelle une solution d'avant le flop ne l'a pas travaillée. */
const SELDOM = 1e-3;
/** Fréquence de chaque action pour une main. `null` : la réponse ne parle pas de cette main. */
export function rowOf({ play, range, method }: Answer, hole: Hole): number[] | null {
  const combo = comboIndex(...hole);
  // Une main que la solution n'amène pas là y garde ses fréquences de départ, qui ne disent rien.
  if (method === 'duel-preflop' && range[combo] < SELDOM) return null;
  const row = play.map((r) => r[combo]);
  return row.reduce((a, b) => a + b, 0) > 0 ? row : null;
}

/** D'où vient un choix ou une note. */
export type Basis = 'solveur' | 'approximation' | 'heuristique';
const basisOf = ({ label, method }: Answer): Basis =>
  label === 'resolu' || method === 'duel-preflop'
    ? 'solveur'
    : label === 'heuristique' || label === 'non-couvert'
      ? 'heuristique'
      : 'approximation';

/**
 * Tire l'action de la place qui parle, selon les fréquences de la stratégie. `rules` : bot à règles, qui ne
 * voit lui aussi que ses cartes, pour ce que le solveur ne couvre pas.
 */
export async function duelMove(
  ask: Ask,
  s: HandState,
  rng: Rng,
  rules: () => Promise<Action> | Action,
): Promise<{ action: Action; basis: Basis }> {
  const view = viewFor(s, s.toAct);
  const { answer } = await ask(situationOf(view));
  const row = answer && rowOf(answer, view.config.holes[s.toAct]!);
  if (!row) return { action: await rules(), basis: 'heuristique' };
  let left = rng.next() * row.reduce((a, b) => a + b, 0);
  const at = row.findIndex((x) => (left -= x) < 0);
  const last = row.reduce((k, x, i) => (x > 0 ? i : k), 0);
  return { action: toAction(answer.moves[at < 0 ? last : at], view), basis: basisOf(answer) };
}

export interface DuelOption {
  action: Action;
  play: number;
  /** Perte face à la meilleure action, en centièmes de grosse blinde. `null` : non chiffrée. */
  loss: number | null;
  /** Absent : trop près d'un seuil pour être sûr, ou non chiffrée. */
  verdict?: Verdict | undefined;
}
export interface DuelNote {
  /** Rang de la décision parmi les actions de la main. */
  index: number;
  basis: Basis;
  options: DuelOption[];
  /** Option jouée. `null` : le calcul ne contient pas cette action, ou pas cette main. */
  picked: number | null;
  best: number;
  /** Vrai si la perte contre ce bot est sûre. */
  counted: boolean;
  /**
   * Vrai si la note vaut aussi en général : elle entre dans les points faibles. Après le flop, la range avec
   * laquelle le bot arrive vient de calculs courts : refaite plus longuement, la note change trop souvent.
   */
  trains: boolean;
}

/** Seuils de `solver/src/puzzle/grade.rs` : mêmes notes que les puzzles. */
const LIMITS = { best: 0.005, fine: 0.02 };
/** Marges d'une note sûre : après le flop, celles des puzzles. */
const SURE = { fine: 0.01, played: 0.25, wrong: 0.06 };
const PREFLOP = { fine: 0.012, played: 0.15 };
/** Calcul sur une partie des cartes : seules les notes très nettes se disent, sans compter. */
const ROUGH = { good: 0.01, played: 0.25, wrong: 0.05, seldom: 0.05 };
/** Avant le flop, la base des seuils ne descend pas sous 5 bb, et un gain se trompe de `GAIN_ERROR`. */
const FLOOR = 500;
/** Écart à l'équilibre au-delà duquel une note ne compte pas, en part du pot. */
const GAP = 0.005;
/** Deux tailles voisines à moins de cela près ont la même note. */
const NEAR = 1.1;

function verdictOf(
  loss: number,
  play: number,
  base: number,
  preflop: boolean,
  basis: Basis,
): Verdict | undefined {
  const part = loss / base;
  if (basis !== 'solveur')
    return part <= ROUGH.good && play >= ROUGH.played
      ? 'best'
      : part >= ROUGH.wrong && play < ROUGH.seldom
        ? 'mistake'
        : undefined;
  const best = part <= LIMITS.best;
  if (preflop) {
    if (best) return 'best';
    if (part <= PREFLOP.fine && play >= PREFLOP.played) return 'ok';
    return loss >= LIMITS.fine * base + 2 * GAIN_ERROR ? 'mistake' : undefined;
  }
  if (part <= SURE.fine && play >= SURE.played) return best ? 'best' : 'ok';
  return part >= SURE.wrong ? 'mistake' : undefined;
}

/** Note l'action jouée depuis `s`, d'après la réponse du solveur à cette décision. */
export function gradeMove(
  answer: Answer | null,
  s: HandState,
  hole: Hole,
  action: Action,
  index: number,
): DuelNote {
  const found = answer && rowOf(answer, hole);
  // Partout la même fréquence au millionième : le calcul n'a pas travaillé cette main, il n'y a rien à lire.
  const blank = found && found.length > 1 && found.every((x) => Math.abs(x - found[0]) < 1e-6);
  const row = blank ? null : found;
  if (!answer || !row)
    return {
      index,
      basis: answer ? basisOf(answer) : 'heuristique',
      options: [],
      picked: null,
      best: -1,
      counted: false,
      trains: false,
    };
  const combo = comboIndex(...hole);
  const preflop = s.street === 'preflop';
  const { gap, distance } = answer;
  const guessed = distance?.gaps.some((g) => g.kind === 'estimees' || g.kind === 'inattendu');
  const close = preflop ? (distance?.value ?? 0) < NEAR - 1 : gap !== null && gap.value <= GAP;
  const source = basisOf(answer);
  const basis = source === 'solveur' && (guessed || !close) ? 'approximation' : source;
  const base = preflop ? Math.max(FLOOR, potTotal(s)) : potTotal(s);
  // Se coucher ne coûte rien de plus : son gain est connu même quand le solveur ne le chiffre pas.
  const gains = answer.moves.map((m, a) =>
    m.type === 'fold' ? 0 : (answer.gains?.[a][combo] ?? NaN),
  );
  const known = answer.gains !== null && gains.some((g, a) => row[a] > 0 && !Number.isNaN(g));
  const top = gains.reduce((m, g) => (g > m ? g : m), -Infinity);
  const options = answer.moves.map((m, a): DuelOption => {
    const loss = known && !Number.isNaN(gains[a]) ? top - gains[a] : null;
    return {
      action: toAction(m, s),
      play: row[a],
      loss,
      verdict: loss === null ? undefined : verdictOf(loss, row[a], base, preflop, basis),
    };
  });
  const far = (o: DuelOption) =>
    o.action.type !== action.type
      ? Infinity
      : 'to' in o.action && 'to' in action
        ? Math.max(o.action.to / action.to, action.to / o.action.to)
        : 1;
  const near = options.reduce((b, o, i) => (far(o) < far(options[b]) ? i : b), 0);
  const picked = far(options[near]) <= NEAR ? near : null;
  const counted = basis === 'solveur' && picked !== null && options[picked].verdict !== undefined;
  return {
    index,
    basis,
    options,
    picked,
    best: known ? gains.indexOf(top) : row.indexOf(Math.max(...row)),
    counted,
    trains: counted && preflop,
  };
}

/** Relit une main finie : une note par décision de `hero`. */
export async function reviewDuel(
  ask: Ask,
  setup: HandSetup,
  actions: readonly Action[],
  hero: number,
): Promise<DuelNote[]> {
  const states = replay(setup, actions);
  const notes: DuelNote[] = [];
  for (const [i, action] of actions.entries()) {
    const s = states[i];
    if (s.toAct !== hero) continue;
    const view = viewFor(s, hero);
    const hole = view.config.holes[hero]!;
    // Les tailles jouées ensuite sur cette rue sont dans l'arbre : l'action notée y est exactement.
    const later = states.at(-1)!.log.slice(i);
    const same = later.filter((e) => e.street === s.street);
    const lastBet = same.findLastIndex((e) => e.type === 'bet' || e.type === 'raise');
    const { answer } = await ask(situationOf(view), {
      ahead: same.slice(0, lastBet + 1).map(toMove),
      seen: { seat: hero, combo: comboIndex(...hole) },
    });
    const note = gradeMove(answer, view, hole, action, i);
    if (note.counted && s.street !== 'preflop') {
      // Le même coup a plusieurs équilibres : la note tient si elle vaut aussi face à celui qu'a joué le bot.
      const played = await ask(situationOf(view));
      const again = gradeMove(played.answer, view, hole, action, i);
      const verdict = note.options[note.picked!].verdict;
      if (!again.counted || again.options[again.picked!].verdict !== verdict) {
        note.counted = false;
        note.options[note.picked!].verdict = undefined;
      }
    }
    notes.push(note);
  }
  return notes;
}

/** Notion qu'une décision fait travailler. */
export function conceptOf(s: HandState): Concept {
  const seat = s.toAct;
  const facing = !legalActions(s)!.canCheck;
  const bets = s.log.filter((e) => e.type === 'bet' || e.type === 'raise');
  if (s.street === 'preflop') {
    if (Math.min(...s.config.stacks) <= 15 * s.config.bigBlind) return 'tapis-court';
    return bets.length > 1
      ? 'sur-relance'
      : bets.length || !facing
        ? 'defense-blindes'
        : 'ouverture';
  }
  if (facing) return s.street === 'river' ? 'bluff-catch' : 'cote-du-pot';
  if (s.street === 'river') {
    const { made } = describeHand(s.config.holes[seat]!, visibleBoard(s));
    return made === 'rien' || made === 'as-haut' ? 'bluff' : 'valeur';
  }
  return bets.at(-1)?.seat === seat ? 'mise-de-continuation' : 'position';
}
