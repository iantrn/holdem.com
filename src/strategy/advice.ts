import type { Card } from '../domain/cards.ts';
import {
  actsAfter,
  applyAction,
  legalActions,
  potTotal,
  price,
  viewFor,
  visibleBoard,
  type ActionType,
  type HandState,
  type Hole,
  type LegalActions,
  type Street,
} from '../domain/hand.ts';
import type { Concept, Verdict } from '../domain/scenario.ts';
import { CHART_ASSUMPTIONS, chartRanges, HEADS_UP_ASSUMPTIONS } from './charts.ts';
import type { EquityResult } from './equity.ts';
import {
  classifier,
  engaged,
  equityVersus,
  opponentRange,
  oversized,
  weigh,
  type OpponentRange,
} from './opponents.ts';
import { preflopNode, type PreflopNode } from './preflop.ts';
import { PUSH_FOLD_GAME, pushFoldAt } from './pushfold.ts';
import { cellIndex, cellInfo, cellName, cellOfCards, type Range } from './ranges.ts';
import {
  describeHand,
  flopTexture,
  improvingCards,
  type HandStrength,
  type OutGroup,
} from './strength.ts';

/** Une ligne possible, jugée d'après les règles de ce fichier. */
export interface Line {
  type: ActionType;
  verdict: Verdict;
  why: string;
  /** Total conseillé pour une mise ou une relance. */
  to?: number;
}

export interface Advice {
  street: Street;
  node: PreflopNode | null;
  lines: Line[];
  /** Faits calculés, sans hypothèse sur l'adversaire. */
  facts: {
    pot: number;
    toCall: number;
    requiredEquity: number | null;
    stack: number;
    effectiveStack: number;
    /** Rapport tapis effectif / pot, à partir du flop. */
    spr: number | null;
    hand: HandStrength | null;
    outs: OutGroup[];
  };
  /** Équité contre les ranges estimées, null si elle ne sert pas à la décision. */
  equity: (Pick<EquityResult, 'method' | 'trials'> & { value: number; margin: number }) | null;
  opponents: OpponentRange[];
  basis: 'heuristique' | 'solveur';
  concepts: Concept[];
  assumptions: string[];
}

export interface AdviceOptions {
  seed: string;
  samples?: number;
}

const pc = (x: number): string => `${Math.round(x * 100)} %`;
const amount = (x: number, bigBlind: number): string =>
  `${String(Math.round((100 * x) / bigBlind) / 100).replace('.', ',')} bb`;

/** Écart d'équité sous lequel une décision est dite serrée, vu l'incertitude des ranges estimées. */
export const CLOSE = 0.05;

/**
 * Équité contre les mains qui paient, à partir de laquelle miser pour la valeur s'impose à deux joueurs.
 * En dessous, la parole passe devant. Seuil mesuré : `scripts/banc-heuristique.ts`.
 */
const SOLID_VALUE = 0.75;
const BEFORE: Partial<Record<Street, Street>> = { turn: 'flop', river: 'turn' };

/** Profondeur jusqu'à laquelle le jeu tapis ou fold résolu sert de référence. */
const PUSH_FOLD_DEPTH = 12;

/** Conseille la place qui doit parler. Ne lit que ce que cette place voit. */
export function advise(full: HandState, options: AdviceOptions): Advice {
  const legal = legalActions(full);
  if (!legal) throw new Error('Aucune décision à conseiller');
  const state = viewFor(full, legal.seat);
  const hole = state.config.holes[legal.seat];
  if (!hole) throw new Error('Les cartes de la place à conseiller sont inconnues');
  return state.street === 'preflop'
    ? preflop(state, legal, hole, options)
    : postflop(state, legal, hole, options);
}

const rivals = (s: HandState, seat: number): number[] =>
  s.stacks.map((_, i) => i).filter((i) => i !== seat && !s.folded[i]);

function commonFacts(s: HandState, legal: LegalActions) {
  const { seat, callAmount } = legal;
  const others = rivals(s, seat);
  return {
    pot: potTotal(s),
    toCall: callAmount,
    requiredEquity: callAmount ? price(s, seat, callAmount).equity : null,
    stack: s.stacks[seat],
    effectiveStack: Math.min(s.stacks[seat], Math.max(...others.map((i) => s.stacks[i]))),
  };
}

function equityAgainst(
  hole: Hole,
  board: readonly Card[],
  ranges: OpponentRange[],
  { seed, samples }: AdviceOptions,
): ReturnType<typeof equityVersus> {
  const combos = ranges.map((r) => r.combos);
  return equityVersus(hole, combos, {
    board,
    seed,
    samples: samples ?? 40_000,
    // Avant le flop, à plusieurs, ou sous un petit budget de tirages, l'énumération complète serait trop lente.
    method:
      !board.length || ranges.length > 1 || (samples !== undefined && board.length < 4)
        ? 'sampled'
        : undefined,
  });
}

const ESTIMATED =
  'Ranges adverses estimées d’après les chartes et les actions, sans regarder les cartes réelles.';

/** Hypothèses à énoncer avec une équité estimée. */
function rangeNotes(s: HandState, seat: number, ranges: OpponentRange[], widened: boolean) {
  const notes = [ESTIMATED];
  if (widened || ranges.some((r) => r.widened))
    notes.push(
      'Ces actions ne laissent aucune main plausible avec les cartes visibles : toutes les mains possibles sont supposées.',
    );
  const live = rivals(s, seat);
  if (live.length > 1 && live.some((i) => s.stacks[i] === 0))
    notes.push(
      'Un joueur est à tapis : l’équité est comparée au pot total, sans séparer les pots annexes.',
    );
  return notes;
}

const brief = (e: EquityResult): Advice['equity'] => ({
  method: e.method,
  trials: e.trials,
  value: e.equity[0],
  margin: e.margin[0],
});

/** Plus personne ne pourra miser après ce paiement. */
function closesAction(s: HandState, legal: LegalActions): boolean {
  if (!legal.callAmount) return false;
  const others = rivals(s, legal.seat);
  if (legal.callIsAllIn) return others.filter((i) => s.stacks[i] > 0).length < 2;
  return others.every((i) => s.stacks[i] === 0);
}

/* Préflop */

/** Case voisine d'un cran, dans la même famille. */
function nearRange(range: Range, cell: number): boolean {
  const { high, low, suited } = cellInfo(cell);
  const around =
    high === low
      ? [
          [high + 1, low + 1],
          [high - 1, low - 1],
        ]
      : [
          [high, low + 1],
          [high, low - 1],
          [high + 1, low],
          [high - 1, low],
        ];
  return around.some(
    ([h, l]) =>
      h <= 12 && l >= 0 && (high === low || h > l) && range[cellIndex(h, l, suited)] >= 0.5,
  );
}
/** Case dont une voisine n'appartient pas à la range. */
function atEdge(range: Range, cell: number): boolean {
  return nearRange(
    range.map((w) => 1 - w),
    cell,
  );
}

const SPOT_CONCEPT: Record<PreflopNode['spot'], Concept> = {
  ouverture: 'ouverture',
  option: 'defense-blindes',
  'face-ouverture': 'sur-relance',
  'face-sur-relance': 'sur-relance',
  'face-4-bet': 'sur-relance',
  'face-a-froid': 'sur-relance',
};

function preflopSize(s: HandState, legal: LegalActions, node: PreflopNode): number {
  const { bigBlind, button, stacks } = s.config;
  const seats = stacks.length;
  const max = legal.raise?.max ?? 0;
  let to: number;
  if (node.raiser < 0) {
    to = (node.position === 'SB' ? 3 : 2.5) * bigBlind + node.limpers * bigBlind;
    if (node.spot === 'option') to = (3.5 + node.limpers) * bigBlind;
  } else {
    const inPosition = actsAfter(legal.seat, node.raiser, button, seats);
    const factor = node.spot === 'face-ouverture' ? (inPosition ? 3 : 4) : 2.3;
    to = s.currentBet * (factor + node.callers);
  }
  const rounded = Math.round(to / (bigBlind / 2)) * (bigBlind / 2);
  const min = legal.raise?.min ?? 0;
  // Au-delà de 40 % du tapis, garder un reste n'a plus d'intérêt.
  return rounded >= 0.4 * max ? max : Math.max(min, Math.round(rounded));
}

function preflop(s: HandState, legal: LegalActions, hole: Hole, options: AdviceOptions): Advice {
  const { seat } = legal;
  const { bigBlind } = s.config;
  const seats = s.stacks.length;
  const node = preflopNode(s.config, s.log, seat);
  const facts = { ...commonFacts(s, legal), spr: null, hand: null, outs: [] };
  const cell = cellOfCards(hole[0], hole[1]);
  const name = cellName(cell);
  const others = rivals(s, seat);
  const depth =
    Math.min(s.config.stacks[seat], Math.max(...others.map((i) => s.config.stacks[i]))) / bigBlind;
  const base = {
    street: s.street,
    node,
    facts,
    equity: null,
    opponents: [] as OpponentRange[],
    basis: 'heuristique' as const,
  };
  const concept: Concept =
    node.spot === 'face-ouverture' && (node.position === 'BB' || node.position === 'SB')
      ? 'defense-blindes'
      : SPOT_CONCEPT[node.spot];

  const solved = seats === 2 && depth <= PUSH_FOLD_DEPTH ? pushFoldAt(depth) : null;
  // Le jeu résolu : tapis d'entrée au bouton, puis réponse de la grosse blinde. Rien d'autre.
  const pushing = !s.log.length && node.position === 'BTN' && !closesAction(s, legal);
  const answering = s.log.length === 1 && s.log[0].type === 'raise' && s.log[0].allIn;
  if (solved && (pushing || answering)) {
    const range = pushing ? solved.push : solved.call;
    const yes = range[cell] >= 0.5;
    const near = yes ? atEdge(range, cell) : nearRange(range, cell) || range[cell] > 0;
    const verb = pushing ? 'met à tapis' : 'suit';
    const text = yes
      ? `À ${solved.stack} bb, l’équilibre calculé ${verb} avec ${name}.`
      : `À ${solved.stack} bb, l’équilibre calculé couche ${name}.`;
    const border = near ? ' La main est à la frontière : l’écart est faible.' : '';
    const lines: Line[] = [
      { type: 'fold', verdict: yes ? (near ? 'ok' : 'mistake') : 'best', why: text + border },
    ];
    const act = yes ? 'best' : near ? 'ok' : 'mistake';
    if (pushing) {
      if (legal.raise)
        lines.push({ type: 'raise', to: legal.raise.max, verdict: act, why: text + border });
      lines.push({
        type: 'call',
        verdict: act === 'mistake' ? 'mistake' : 'ok',
        why: 'Entrer sans relancer sort du jeu résolu, qui ne connaît que tapis ou fold.',
      });
    } else lines.push({ type: 'call', verdict: act, why: text + border });
    return {
      ...base,
      lines: ensureBest(lines),
      basis: 'solveur',
      concepts: ['tapis-court'],
      assumptions: [PUSH_FOLD_GAME],
    };
  }

  // Paiement qui met fin aux mises, prix inhabituel ou situation sans charte : la cote décide.
  const closes = closesAction(s, legal);
  if (
    legal.callAmount &&
    (closes ||
      legal.callIsAllIn ||
      legal.callAmount > 0.25 * s.config.stacks[seat] ||
      oversized(s) ||
      (!node.chart && node.raiser >= 0))
  ) {
    const opponents = engaged(s, seat).map((i) => opponentRange(s, i, hole));
    const e = equityAgainst(hole, [], opponents, options);
    const eq = e.equity[0];
    const need = facts.requiredEquity!;
    // S'il reste des mises ou des joueurs à venir, une partie de l'équité se perdra.
    const realized = closes || legal.callIsAllIn ? 1 : 0.92;
    const gap = eq * realized - need;
    const fair = 1 / (opponents.length + 1);
    const live = opponents.some((o) => s.stacks[o.seat] > 0);
    const why =
      `Il faut ${pc(need)} d’équité, la main en a environ ${pc(eq)} contre les ranges estimées.` +
      (realized < 1 && eq > need && gap < CLOSE
        ? ' Une partie se perdra, car le coup n’est pas fini.'
        : '');
    const jam = legal.raise !== null && live && eq >= fair + 0.08 && gap > 0;
    const lines: Line[] = [
      { type: 'fold', verdict: gap <= 0 ? 'best' : gap < CLOSE ? 'ok' : 'mistake', why },
      {
        type: 'call',
        verdict: gap > 0 ? (jam ? 'ok' : 'best') : gap > -CLOSE ? 'ok' : 'mistake',
        why,
      },
    ];
    if (legal.raise)
      lines.push({
        type: 'raise',
        to: legal.raise.max,
        verdict: jam ? 'best' : gap > CLOSE ? 'ok' : 'mistake',
        why: !live
          ? 'Relancer n’ajoute rien contre un joueur déjà à tapis, sauf pour écarter les autres.'
          : jam
            ? `Avec environ ${pc(eq)} d’équité contre ces ranges, mettre le reste du tapis est favorable.`
            : `Avec environ ${pc(eq)} d’équité contre ces ranges, mettre le reste du tapis est risqué.`,
      });
    const assumptions = rangeNotes(s, seat, opponents, e.widened);
    if (!closes && !node.chart)
      assumptions.push('Aucune charte ne couvre une relance subie après une simple entrée.');
    else if (!closes)
      assumptions.push('Le prix à payer sort des chartes : la décision se juge à la cote.');
    return {
      ...base,
      lines: ensureBest(lines),
      equity: brief(e),
      opponents,
      concepts: ['cote-du-pot', ...(depth <= 25 ? (['tapis-court'] as Concept[]) : [])],
      assumptions,
    };
  }

  const chart = node.chart && chartRanges(node.chart);
  const raise = chart?.raise ?? [];
  const call = chart?.call ?? [];
  const inRaise = raise[cell] >= 0.5;
  const inCall = call[cell] >= 0.5;
  const playable = raise.map((w, c) => Math.max(w, call[c]));
  const edge = inRaise || inCall ? atEdge(playable, cell) : nearRange(playable, cell);
  const title = node.chart?.title ?? '';
  const place = inRaise
    ? 'relance'
    : inCall
      ? 'paie'
      : node.spot === 'option'
        ? 'ne relance pas'
        : 'couche';
  const said =
    `${node.spot === 'option' ? 'Repère : la' : 'La'} charte « ${title} » ${place} ${inCall ? 'avec ' : ''}${name}`.replace(
      /(relance|ne relance pas) (\S+)$/,
      '$1 avec $2',
    );
  const border = edge ? ' La main est à la frontière de la range.' : '';
  const lines: Line[] = [];
  if (legal.canFold)
    lines.push({
      type: 'fold',
      verdict: inRaise || inCall ? (edge && !inRaise ? 'ok' : edge ? 'ok' : 'mistake') : 'best',
      why: `${said}.${border}`,
    });
  if (legal.canCheck)
    lines.push({
      type: 'check',
      verdict: inRaise ? 'ok' : 'best',
      why: inRaise
        ? `${said} : voir le flop gratuitement reste correct, mais une bonne main gagne à grossir le pot.`
        : 'Voir le flop ne coûte rien.',
    });
  if (legal.callAmount)
    lines.push({
      type: 'call',
      verdict: inCall
        ? 'best'
        : inRaise
          ? 'ok'
          : node.spot === 'ouverture'
            ? edge && node.limpers > 0
              ? 'ok'
              : 'mistake'
            : edge
              ? 'ok'
              : 'mistake',
      why:
        node.spot === 'ouverture'
          ? inRaise
            ? `${said}. Entrer sans relancer laisse les blindes voir un flop à bas prix.`
            : `${said}. Entrer sans relancer avec cette main n’arrange rien.${border}`
          : `${said}.${border}`,
    });
  if (legal.raise) {
    const to = preflopSize(s, legal, node);
    const loose = node.spot === 'face-ouverture' || node.spot === 'option';
    lines.push({
      type: 'raise',
      to,
      verdict: inRaise
        ? 'best'
        : (inCall && (loose || nearRange(raise, cell))) || (!inCall && nearRange(raise, cell))
          ? 'ok'
          : 'mistake',
      why: inRaise
        ? `${said}. Taille habituelle : ${amount(to, bigBlind)}.`
        : inCall
          ? `${said}. La relancer la transforme en bluff.`
          : `${said}.${border}`,
    });
  }
  const assumptions = [seats === 2 ? HEADS_UP_ASSUMPTIONS : CHART_ASSUMPTIONS];
  if (depth < 60)
    assumptions.push(
      `Le tapis effectif est ici de ${amount(depth * bigBlind, bigBlind)} : la charte reste un repère, moins sûr à cette profondeur.`,
    );
  if (node.spot === 'option')
    assumptions.push(
      'Aucune charte ne couvre exactement un pot sans relance : la plus proche sert de repère.',
    );
  if (node.limpers || node.callers)
    assumptions.push('Plusieurs joueurs sont déjà entrés : la charte suppose un duel.');
  return { ...base, lines: ensureBest(lines), concepts: [concept], assumptions };
}

/** Toujours au moins une ligne recommandée : à défaut, la meilleure disponible. */
function ensureBest(lines: Line[]): Line[] {
  if (lines.some((l) => l.verdict === 'best')) return lines;
  const target =
    lines.find((l) => l.verdict === 'ok') ?? lines.find((l) => l.type === 'fold') ?? lines[0];
  return lines.map((l) => (l === target ? { ...l, verdict: 'best' } : l));
}

/* Postflop */

function postflop(s: HandState, legal: LegalActions, hole: Hole, options: AdviceOptions): Advice {
  const { seat } = legal;
  const { bigBlind, button } = s.config;
  const board = visibleBoard(s);
  const river = s.street === 'river';
  const others = rivals(s, seat);
  const n = others.length;
  const opponents = others.map((i) => opponentRange(s, i, hole));
  const e = equityAgainst(hole, board, opponents, options);
  const eq = e.equity[0];
  const hand = describeHand(hole, board);
  const bucket = classifier(board)(hole);
  const strongDraw =
    !river && hand.draws.some((d) => d === 'tirage-couleur' || d === 'tirage-quinte');
  const common = commonFacts(s, legal);
  const pot = common.pot;
  const last = others.every((i) => actsAfter(seat, i, button, s.stacks.length));
  const aggressor = s.log.findLast(
    (x) => x.street !== s.street && (x.type === 'bet' || x.type === 'raise'),
  )?.seat;
  const initiative = aggressor === seat;
  /** Le dernier relanceur parle après : lui laisser la main est la ligne habituelle. */
  const defer =
    !initiative &&
    aggressor !== undefined &&
    others.includes(aggressor) &&
    s.stacks[aggressor] > 0 &&
    actsAfter(aggressor, seat, button, s.stacks.length);
  /** Il a renoncé à miser à la rue précédente : l'attendre encore ne rapporte plus autant. */
  const gaveUp =
    n === 1 &&
    defer &&
    s.log.some((x) => x.seat === aggressor && x.type === 'check' && x.street === BEFORE[s.street]);
  const vs = n === 1 ? 'la range estimée' : 'les ranges estimées';
  /** Équité contre les seules mains qui continueraient face à une mise. */
  const equityWhenCalled = (big: boolean): number => {
    const callers = opponents.map((o) => ({ ...o, combos: weigh(o.combos, board, big) }));
    if (callers.some((c) => !c.combos.a.length)) return eq;
    return equityAgainst(hole, board, callers, options).equity[0];
  };
  const base = {
    street: s.street,
    node: null,
    facts: {
      ...common,
      spr: pot > 0 ? common.effectiveStack / pot : null,
      hand,
      outs: improvingCards(hole, board),
    },
    equity: brief(e),
    opponents,
    basis: 'heuristique' as const,
    assumptions: rangeNotes(s, seat, opponents, e.widened),
  };
  const lines: Line[] = [];
  const concepts: Concept[] = [];

  if (legal.canCheck) {
    const called = legal.bet ? equityWhenCalled(false) : eq;
    const fair = 1 / (n + 1);
    const worthy =
      bucket === 'monstre' ||
      bucket === 'fort' ||
      bucket === 'bon' ||
      (bucket === 'moyen' && called >= fair + 0.1);
    const value = legal.bet !== null && worthy && called >= fair && eq >= fair + 0.05;
    const thin = n === 1 && called < SOLID_VALUE;
    const waits = defer && !(gaveUp && bucket === 'monstre');
    const size = betSize(s, legal, board);
    const sizeText = `Taille habituelle ici : ${amount(size, bigBlind)}, soit ${pc(size / pot)} du pot.`;
    let bet: Omit<Line, 'type'>;
    let check: Omit<Line, 'type'>;
    if (value) {
      const must =
        river && last && called >= fair + 0.15 && (bucket === 'monstre' || bucket === 'fort');
      bet = {
        verdict: thin || (waits && !river) ? 'ok' : 'best',
        why: `Vous gardez environ ${pc(called)} d’équité contre les mains qui paieraient : la mise prend ${thin ? 'un peu de valeur, surtout contre un joueur qui paie trop' : 'de la valeur'}. ${sizeText}`,
      };
      check = {
        verdict: waits || thin ? 'best' : must ? 'mistake' : 'ok',
        why: waits
          ? 'Le dernier relanceur parle après vous et misera souvent : la parole lui laisse cette occasion, et vous gardez le choix de relancer.'
          : thin
            ? 'L’avance est courte contre les mains qui paieraient : la parole garde le pot à la taille de votre main.'
            : must
              ? 'Personne ne peut plus miser après vous : la parole renonce au paiement des mains moins bonnes.'
              : river
                ? last
                  ? 'La parole mène à l’abattage sans rien gagner de plus.'
                  : 'La parole peut inciter à bluffer, mais elle risque de mener à l’abattage sans rien gagner de plus.'
                : 'La parole garde le pot petit et peut inciter à bluffer, mais elle laisse voir une carte gratuite.',
      };
      concepts.push('valeur');
    } else if (strongDraw) {
      const lead = n === 1 && (initiative || last || gaveUp);
      bet = {
        verdict: lead ? 'best' : n === 1 ? 'ok' : 'mistake',
        why:
          n === 1
            ? `Semi-bluff : vous pouvez gagner tout de suite, et votre tirage garde ${pc(called)} d’équité si on vous paie. ${sizeText}`
            : 'À plusieurs, quelqu’un paie presque toujours : le semi-bluff perd son intérêt.',
      };
      check = {
        verdict: lead ? 'ok' : 'best',
        why: 'La parole laisse voir la carte suivante gratuitement si personne ne mise.',
      };
      concepts.push('tirages', 'bluff');
    } else if (bucket === 'moyen' || bucket === 'bon' || eq >= 0.4) {
      bet = {
        verdict: river && called < 0.35 ? 'mistake' : 'ok',
        why: `${called >= fair ? `Contre les mains qui paieraient, vous avez ${pc(called)} d’équité : trop peu d’avance pour une vraie mise de valeur.` : `Les mains qui paient vous battent souvent : ${pc(called)} d’équité contre elles.`} ${river ? 'La mise tourne en bluff une main qui pouvait gagner à l’abattage.' : 'Une petite mise peut protéger la main, sans plus.'}`,
      };
      check = {
        verdict: 'best',
        why:
          eq < 0.6 * fair
            ? `Avec ${pc(eq)} d’équité contre ${vs}, la main gagne rarement : la parole ne coûte rien.`
            : river
              ? `Avec ${pc(eq)} d’équité contre ${vs}, la main peut gagner à l’abattage sans grossir le pot.`
              : `La main vaut l’abattage, avec ${pc(eq)} d’équité contre ${vs}, mais pas ${s.street === 'flop' ? 'trois' : 'deux'} grosses mises.`,
      };
      concepts.push(river ? 'valeur' : 'taille-de-mise');
    } else {
      const bluff = n === 1 && (initiative || last) && (!river || eq < 0.25);
      bet = {
        verdict: bluff ? 'ok' : 'mistake',
        why: bluff
          ? `Vous ne gagnez guère à l’abattage (${pc(eq)} d’équité) : un bluff se défend, si l’adversaire sait se coucher. ${sizeText}`
          : n > 1
            ? 'Bluffer plusieurs joueurs à la fois réussit rarement.'
            : initiative || last
              ? `La main gagne parfois à l’abattage (${pc(eq)} d’équité) : la transformer en bluff n’apporte rien.`
              : 'Sans initiative ni position, ce bluff raconte une histoire peu crédible.',
      };
      check = {
        verdict: 'best',
        why: `Avec ${pc(eq)} d’équité contre ${vs}, renoncer ne coûte rien de plus.`,
      };
      concepts.push(initiative && s.street === 'flop' ? 'mise-de-continuation' : 'bluff');
    }
    if (initiative && s.street === 'flop' && !concepts.includes('mise-de-continuation'))
      concepts.unshift('mise-de-continuation');
    lines.push({ type: 'check', ...check });
    if (legal.bet) lines.push({ type: 'bet', to: size, ...bet });
    return { ...base, lines: ensureBest(lines), concepts };
  }

  const need = common.requiredEquity!;
  const alreadyRaised = s.log.some((x) => x.street === s.street && x.type === 'raise');
  const closing =
    closesAction(s, legal) || (river && applyAction(s, { type: 'call' }).status === 'complete');
  // L'équité brute n'est pas toujours réalisée quand il reste des mises à venir.
  /** Tirage fort à deux joueurs, une carte à venir : il touche ou non, et sait alors quoi faire. */
  const lastCard = n === 1 && strongDraw && s.street === 'turn';
  const weak = bucket === 'rien' || bucket === 'faible';
  const realized = closing
    ? 1
    : // Une relance annonce d'autres mises : une petite main n'ira pas souvent jusqu'à l'abattage.
      n === 1 && alreadyRaised && (weak || bucket === 'moyen')
      ? 0.7
      : weak
        ? 0.85
        : lastCard
          ? 1
          : last
            ? 0.97
            : 0.92;
  const villain = Math.max(...others.map((i) => s.stacks[i]));
  const behind = Math.min(s.stacks[seat] - legal.callAmount, villain);
  // Un tirage caché ou puissant gagne parfois plus que le pot actuel : supplément forfaitaire.
  const gutshot = !river && hand.draws.includes('tirage-ventral');
  const implied =
    closing || behind <= (lastCard ? 0.75 : 1.5) * pot
      ? 0
      : strongDraw
        ? 0.05
        : gutshot && behind > 4 * pot
          ? 0.05
          : 0;
  const gap = eq * realized + implied - need;
  const notes: string[] = [
    `Il faut ${pc(need)} d’équité pour suivre. La main en a environ ${pc(eq)} contre ${vs}.`,
  ];
  if (realized < 1 && gap < CLOSE && eq > need)
    notes.push('Une partie se perdra, car vous devrez parfois abandonner avant l’abattage.');
  if (implied) notes.push('Les gains possibles si le tirage se complète comptent aussi.');
  if (Math.abs(gap) < CLOSE)
    notes.push(
      implied && eq * realized < need - CLOSE
        ? gap > 0
          ? 'Sans ces gains, il faudrait se coucher.'
          : 'Même avec eux, le compte est un peu court.'
        : 'La décision est serrée.',
    );
  const why = notes.join(' ');

  let raise: Omit<Line, 'type'> | null = null;
  if (legal.raise) {
    const called = equityWhenCalled(true);
    const to = raiseSize(s, legal);
    // Tapis profonds, face à une relance au flop : suivre garde ses bluffs dans le coup.
    const trap = n === 1 && alreadyRaised && s.street === 'flop' && !closing && villain > pot;
    if (called >= (alreadyRaised ? 0.68 : 0.58))
      raise = {
        verdict: trap ? 'ok' : 'best',
        to,
        why: `Même contre les mains qui paieraient une relance, vous avez environ ${pc(called)} d’équité : ${trap ? 'relancer encore se défend, mais fait coucher les bluffs' : `grossissez le pot, par exemple à ${amount(to, bigBlind)}`}.`,
      };
    else if (called >= 0.5)
      raise = {
        verdict: 'ok',
        to,
        why: `Contre les mains qui paieraient, l’équité est proche de la moitié (${pc(called)}) : la relance se défend sans s’imposer.`,
      };
    else if (strongDraw && n === 1 && !closing && villain > pot)
      raise = {
        verdict: 'ok',
        to,
        why: `Semi-bluff possible : le tirage garde ${pc(called)} d’équité quand on vous paie.`,
      };
    else
      raise = {
        verdict: 'mistake',
        to,
        why: `Les mains moins bonnes se couchent, les meilleures paient : ${pc(called)} d’équité contre elles.`,
      };
  }
  const raiseBest = raise?.verdict === 'best';
  lines.push({
    type: 'fold',
    verdict: gap <= 0 && !raiseBest ? 'best' : gap < CLOSE ? 'ok' : 'mistake',
    why,
  });
  lines.push({
    type: 'call',
    verdict: raiseBest ? 'ok' : gap > 0 ? 'best' : gap > -CLOSE ? 'ok' : 'mistake',
    why: raiseBest ? `${why} Suivre reste correct, mais laisse de l’argent de côté.` : why,
  });
  if (raise) lines.push({ type: 'raise', ...raise });
  concepts.push('cote-du-pot');
  if (strongDraw) concepts.push('tirages');
  else if (river || bucket === 'moyen' || bucket === 'faible') concepts.push('bluff-catch');
  if (raiseBest) concepts.unshift('valeur');
  return { ...base, lines: ensureBest(lines), concepts };
}

/** Mise habituelle : petite sur un flop sec, plus grosse quand le tableau offre des tirages. */
function betSize(s: HandState, legal: LegalActions, board: readonly Card[]): number {
  if (!legal.bet) return 0;
  const pot = potTotal(s);
  const dry = s.street === 'flop' && flopTexture(board).kind === 'seche';
  const wanted = Math.round((dry ? 1 / 3 : 2 / 3) * pot);
  const step = s.config.bigBlind / 4;
  const to = Math.max(legal.bet.min, Math.round(wanted / step) * step);
  const most = useful(s, legal.seat, legal.bet);
  // Miser presque tout son tapis sans le mettre n'a pas de sens.
  return to >= 0.7 * most ? most : Math.round(to);
}

function raiseSize(s: HandState, legal: LegalActions): number {
  if (!legal.raise) return 0;
  const to = Math.max(legal.raise.min, 3 * s.currentBet);
  const most = useful(s, legal.seat, legal.raise);
  return to >= 0.6 * most ? most : Math.round(to);
}

/** Plus grosse mise utile : au-delà, aucun adversaire ne peut suivre. */
function useful(s: HandState, seat: number, { min, max }: { min: number; max: number }): number {
  const reach = Math.max(...rivals(s, seat).map((i) => s.stacks[i] + s.streetBets[i]));
  return Math.min(max, Math.max(min, reach));
}
