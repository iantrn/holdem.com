import { cardsToString, parseCards, RANKS, type Card } from '../domain/cards.ts';
import { evaluate, categoryOf } from '../domain/evaluator.ts';
import { positionOf, type Hole, type Position } from '../domain/hand.ts';
import { pick, rngFrom, shuffle, type Rng } from '../domain/rng.ts';
import type { Verdict } from '../domain/scenario.ts';
import { CHART_ASSUMPTIONS, facingOpenChart, openingChart } from '../strategy/charts.ts';
import { PUSH_FOLD, PUSH_FOLD_GAME } from '../strategy/pushfold.ts';
import {
  cellCombos,
  cellInfo,
  cellName,
  CELLS,
  countCombos,
  emptyRange,
} from '../strategy/ranges.ts';
import { describeHand, improvingCards, madeRank } from '../strategy/strength.ts';
import { bestCategory, cardsText, missing, reachable } from './best-hand.ts';
import { chartMove, type ChartMove as Move } from './chart-memory.ts';
import type { Choice, GeneratedKind, Question } from './question.ts';

const DECK = Array.from({ length: 52 }, (_, i) => i);
const fr = (n: number, digits = 1) => n.toLocaleString('fr-FR', { maximumFractionDigits: digits });

type Draft = Omit<Question, 'id' | 'kind'>;
const base = {
  facts: [],
  assumptions: [],
  street: null,
  position: null,
  stack: null,
} satisfies Partial<Draft>;

/** Choix numériques : une bonne réponse, des leurres distincts, le tout trié. */
function numeric(
  answer: number,
  decoys: number[],
  format: (n: number) => string,
  why: (n: number, right: boolean) => string,
): Choice[] {
  const values = [answer];
  for (const d of decoys)
    if (d > 0 && values.length < 4 && !values.some((v) => format(v) === format(d))) values.push(d);
  return values
    .sort((a, b) => a - b)
    .map((n) => ({
      label: format(n),
      verdict: n === answer ? 'best' : 'mistake',
      why: why(n, n === answer),
    }));
}

function potOdds(rng: Rng): Draft {
  const pot = pick([4, 6, 8, 9, 10, 12, 15, 18, 20, 24, 30, 40], rng);
  const sizes: [ratio: number, difficulty: 1 | 2 | 3][] = [
    [1 / 2, 1],
    [1, 1],
    [1 / 3, 2],
    [2 / 3, 2],
    [3 / 4, 2],
    [1 / 4, 3],
    [1.5, 3],
    [2, 2],
  ];
  const [ratio, difficulty] = pick(sizes, rng);
  const bet = Math.max(0.5, Math.round(pot * ratio * 2) / 2);
  const need = bet / (pot + 2 * bet);
  const format = (x: number) => `${Math.round(x * 100)} %`;
  return {
    ...base,
    difficulty,
    concepts: ['cote-du-pot'],
    title: 'Cote du pot',
    prompt: `Le pot contient ${fr(pot)} bb. Votre adversaire mise ${fr(bet)} bb. Quelle équité faut-il au minimum pour suivre ?`,
    facts: [
      ['Pot avant la mise', `${fr(pot)} bb`],
      ['Mise à suivre', `${fr(bet)} bb`],
    ],
    choices: numeric(
      need,
      [bet / (pot + bet), bet / pot, need + 0.08, need - 0.07],
      format,
      (n, right) =>
        right
          ? 'C’est le montant à suivre divisé par le pot final.'
          : Math.abs(n - bet / (pot + bet)) < 1e-9
            ? 'Ce calcul oublie votre propre paiement dans le pot final.'
            : Math.abs(n - bet / pot) < 1e-9
              ? 'C’est la taille de la mise par rapport au pot, pas l’équité nécessaire.'
              : 'Reprenez : montant à suivre ÷ pot après avoir suivi.',
    ),
    explanation: `Vous payez ${fr(bet)} bb pour un pot final de ${fr(pot)} + ${fr(bet)} + ${fr(bet)} = ${fr(pot + 2 * bet)} bb. ${fr(bet)} ÷ ${fr(pot + 2 * bet)} = ${fr(need * 100)} %.`,
    lessons: ['cote-du-pot'],
    basis: 'exact',
  };
}

function outs(rng: Rng): Draft {
  for (;;) {
    const d = shuffle(DECK, rng);
    const hole = [d[0], d[1]] as Hole;
    const board = d.slice(2, 2 + pick([3, 3, 4], rng));
    const now = describeHand(hole, board);
    const main = now.draws.filter((x) => x !== 'tirage-couleur-differe');
    if (!main.length || madeRank(now.made) >= madeRank('quinte')) continue;
    const strong = improvingCards(hole, board).filter(
      (g) => madeRank(g.made) >= madeRank('quinte') && g.made !== 'full' && g.made !== 'carre',
    );
    const cards = strong.flatMap((g) => g.cards);
    const n = cards.length;
    if (!n) continue;
    const next = n / (52 - 2 - board.length);
    const parts = strong.map(
      (g) =>
        `${g.cards.length} pour ${g.made === 'quinte' ? 'une quinte' : g.made === 'couleur' ? 'une couleur' : 'une quinte flush'}`,
    );
    return {
      ...base,
      difficulty:
        main.length > 1
          ? 4
          : main[0] === 'tirage-couleur'
            ? 1
            : main[0] === 'tirage-quinte'
              ? 2
              : 3,
      concepts: ['tirages'],
      title: 'Compter ses outs',
      prompt:
        'Combien de cartes vous donnent une quinte, une couleur ou une quinte flush à la prochaine carte ?',
      hole: cardsToString(hole),
      board: cardsToString(board),
      street: board.length === 3 ? 'flop' : 'turn',
      choices: numeric(
        n,
        shuffle([4, 8, 9, 12, 15, n + 1, n - 1, n + 3], rng),
        (x) => String(x),
        (_, right) =>
          right
            ? 'Chaque carte est comptée une seule fois.'
            : 'Recomptez couleur et quinte séparément, puis retirez les cartes comptées deux fois.',
      ),
      explanation: `${parts.join(', ')} : ${n} cartes en tout. Sur ${52 - 2 - board.length} cartes inconnues, cela fait ${fr(next * 100)} % de chances à la prochaine carte.`,
      lessons: ['outs-et-tirages'],
      basis: 'exact',
    };
  }
}

const CATEGORY_NAMES = [
  'une carte haute',
  'une paire',
  'deux paires',
  'un brelan',
  'une quinte',
  'une couleur',
  'un full',
  'un carré',
  'une quinte flush',
];

function showdown(rng: Rng): Draft {
  const wantClose = rng.next() < 0.75;
  for (;;) {
    const d = shuffle(DECK, rng);
    const board = d.slice(0, 5);
    const [hole, rival] = [d.slice(5, 7), d.slice(7, 9)];
    const a = evaluate([...hole, ...board]);
    const b = evaluate([...rival, ...board]);
    const same = categoryOf(a) === categoryOf(b);
    if (wantClose && !same) continue;
    if (same && categoryOf(a) === 0 && rng.next() < 0.7) continue;
    const winner = Math.sign(a - b);
    const labels = ['Votre adversaire', 'Partage du pot', 'Vous'];
    const sentence = same
      ? winner === 0
        ? `Les deux mains valent exactement ${CATEGORY_NAMES[categoryOf(a)]} identique sur cinq cartes : partage.`
        : `Les deux joueurs ont ${CATEGORY_NAMES[categoryOf(a)]}. Les rangs départagent : ${winner > 0 ? 'vous gagnez' : 'votre adversaire gagne'}.`
      : `Vous avez ${CATEGORY_NAMES[categoryOf(a)]}, votre adversaire ${CATEGORY_NAMES[categoryOf(b)]}.`;
    return {
      ...base,
      difficulty: !same ? 1 : winner === 0 ? 4 : categoryOf(a) <= 1 ? 2 : 3,
      concepts: ['valeur'],
      title: 'Qui gagne ?',
      prompt: 'À l’abattage, à qui revient le pot ?',
      hole: cardsToString(hole),
      rival: cardsToString(rival),
      board: cardsToString(board),
      street: 'river',
      choices: labels.map((label, i) => ({
        label,
        verdict: i - 1 === winner ? 'best' : 'mistake',
        why:
          i - 1 === winner
            ? 'Exact.'
            : 'Formez la meilleure main de cinq cartes pour chacun, puis comparez rang par rang.',
      })),
      explanation: sentence,
      lessons: ['classement-des-mains'],
      basis: 'exact',
    };
  }
}

const CATEGORY_LABELS = [
  'Carte haute',
  'Paire',
  'Deux paires',
  'Brelan',
  'Quinte',
  'Couleur',
  'Full',
  'Carré',
  'Quinte flush',
];

function bestHand(rng: Rng): Draft {
  // Tirer d'abord la réponse : au hasard, le brelan et le carré sortiraient presque toujours.
  const target = pick([3, 4, 4, 5, 5, 7, 7, 8], rng);
  for (;;) {
    const board = shuffle(DECK, rng).slice(0, pick([3, 4, 5, 5], rng));
    if (bestCategory(board) !== target) continue;
    // Un tableau qui fait déjà une quinte ou mieux ne demande plus rien aux deux cartes.
    if (board.length === 5 && categoryOf(evaluate(board)) >= 4) continue;
    const reach = reachable(board);
    const best = reach.findLastIndex((r) => r !== undefined);
    const winner = reach[best]!;
    const others = CATEGORY_NAMES.map((_, c) => c)
      .filter((c) => c !== best && (reach[c] || missing(c, board)))
      .sort((a, b) => Math.abs(a - best) - Math.abs(b - best));
    if (others.length < 3) continue;
    const shown = [best, ...shuffle(others.slice(0, 4), rng).slice(0, 3)].sort((a, b) => a - b);
    const total = ((52 - board.length) * (51 - board.length)) / 2;
    // Une catégorie plus basse mais possible est le piège de la question.
    const traps = reach.filter((r, c) => r && c >= 4).length;
    return {
      ...base,
      difficulty: best === 8 ? 4 : best === 3 ? 2 : best === 5 ? 1 : traps > 2 ? 3 : 2,
      concepts: ['texture', 'valeur'],
      title: 'La meilleure main possible',
      prompt: `Quelle est la meilleure main qu’un joueur puisse avoir sur ce tableau ?${board.length < 5 ? ' Les cartes à venir ne comptent pas.' : ''}`,
      board: cardsToString(board),
      street: board.length === 3 ? 'flop' : board.length === 4 ? 'turn' : 'river',
      choices: shown.map((c) => {
        const found = reach[c];
        return {
          label: CATEGORY_LABELS[c],
          verdict: c === best ? 'best' : 'mistake',
          why: !found
            ? `Impossible ici : ${missing(c, board)}`
            : c === best
              ? `Possible avec ${cardsText(found.hole)}, et rien ne fait mieux.`
              : `Possible avec ${cardsText(found.hole)}, mais ${CATEGORY_NAMES[best]} fait mieux.`,
        };
      }),
      explanation: `Avec ${cardsText(winner.hole)}, un joueur a ${CATEGORY_NAMES[best]}, et aucune autre main ne le bat. Sur ${fr(total)} combinaisons de deux cartes, ${fr(winner.count)} ${winner.count > 1 ? 'donnent' : 'donne'} ${CATEGORY_NAMES[best]}.`,
      lessons: ['classement-des-mains', 'textures-de-flop'],
      basis: 'exact',
    };
  }
}

/** « la main assortie AKs » : le suffixe s ou o ne s'apprend qu'avec les ranges. */
function namedHand(cell: number): string {
  const { high, low, suited } = cellInfo(cell);
  const kind = high === low ? 'la paire' : suited ? 'la main assortie' : 'la main dépareillée';
  return `${kind} ${cellName(cell)}`;
}

function combos(rng: Rng): Draft {
  for (;;) {
    const cell = rng.int(CELLS);
    const { high, low, suited } = cellInfo(cell);
    const d = shuffle(DECK, rng);
    const board = d.slice(0, pick([0, 3, 3, 4], rng));
    const hole = d.slice(5, 7);
    const seen = [...hole, ...board];
    const blocked = seen.filter((c) => c >> 2 === high || c >> 2 === low).length;
    if (!blocked && rng.next() < 0.9) continue;
    const range = emptyRange();
    range[cell] = 1;
    const n = countCombos(range, seen);
    if (!n) continue;
    const full = cellCombos(cell);
    const named = namedHand(cell);
    const removed = (r: number) => seen.filter((c) => c >> 2 === r).length;
    const working =
      high === low
        ? `Il reste ${4 - removed(high)} ${RANKS[high]}, soit ${n} paires possibles.`
        : `Il reste ${4 - removed(high)} ${RANKS[high]} et ${4 - removed(low)} ${RANKS[low]}. En ne gardant que les couleurs ${suited ? 'identiques' : 'différentes'}, on obtient ${n}.`;
    return {
      ...base,
      difficulty: blocked === 0 ? 1 : high === low ? 2 : suited ? 3 : 4,
      concepts: ['bluff-catch'],
      title: 'Compter les combinaisons',
      prompt: `Vous voyez vos cartes${board.length ? ' et le tableau' : ''}. Combien de combinaisons de ${named} votre adversaire peut-il encore avoir ?`,
      hole: cardsToString(hole),
      board: cardsToString(board),
      street: board.length === 0 ? 'preflop' : board.length === 3 ? 'flop' : 'turn',
      choices: numeric(
        n,
        shuffle([full, n + 1, n - 1, n + 3, 6, 4, 12, 9], rng),
        String,
        (x, right) =>
          right
            ? 'Les cartes visibles ne peuvent pas être dans sa main.'
            : x === full
              ? 'C’est le compte sans retirer les cartes visibles.'
              : 'Comptez les cartes restantes de chaque rang, puis les paires possibles.',
      ),
      explanation: `Sans carte visible, ${named} compte ${full} combinaisons. ${working}`,
      lessons: ['compter-les-combos'],
      basis: 'exact',
    };
  }
}

const neighbours = (cell: number): number[] => {
  const [row, col] = [Math.floor(cell / 13), cell % 13];
  return (
    [
      [row - 1, col],
      [row + 1, col],
      [row, col - 1],
      [row, col + 1],
    ] as const
  )
    .filter(([r, c]) => r >= 0 && c >= 0 && r < 13 && c < 13)
    .map(([r, c]) => r * 13 + c);
};

/** Une charte n'est pas une vérité : l'action d'une case voisine reste défendable. */
function verdictNear(cell: number, move: Move, moveOf: (cell: number) => Move): Verdict {
  if (moveOf(cell) === move) return 'best';
  return neighbours(cell).some((n) => moveOf(n) === move) ? 'ok' : 'mistake';
}

function dealCell(cell: number, rng: Rng): Card[] {
  const { high, low, suited } = cellInfo(cell);
  const suits = shuffle([0, 1, 2, 3], rng);
  return [high * 4 + suits[0], low * 4 + (suited ? suits[0] : suits[1])];
}

/** Choisit une case plutôt près d'une frontière, pour que la question ait un intérêt. */
function interestingCell(
  moveOf: (cell: number) => Move,
  rng: Rng,
): { cell: number; edge: boolean } {
  for (let i = 0; ; i++) {
    const cell = rng.int(CELLS);
    const edge = neighbours(cell).some((n) => moveOf(n) !== moveOf(cell));
    if (edge || rng.next() < 0.15 || i > 200) return { cell, edge };
  }
}

/** Chaque place en toutes lettres : « votre place : … », puis comme sujet d'une phrase. */
const PLACES: Record<Position, [place: string, who: string]> = {
  UTG: ['première à parler (UTG)', 'Le premier à parler (UTG)'],
  HJ: ['deux sièges avant le bouton (HJ)', 'Le joueur assis deux sièges avant le bouton (HJ)'],
  CO: ['juste avant le bouton (CO)', 'Le joueur assis juste avant le bouton (CO)'],
  BTN: ['le bouton', 'Le bouton'],
  SB: ['la petite blinde', 'La petite blinde'],
  BB: ['la grosse blinde', 'La grosse blinde'],
};

function preflopChart(rng: Rng): Draft {
  const seats = 6;
  const order = [3, 4, 5, 0, 1, 2];
  const heroIndex = rng.int(6);
  const hero = order[heroIndex];
  const position = positionOf(hero, 0, seats);
  const openerIndex =
    heroIndex > 0 && (position === 'BB' || rng.next() < 0.5) ? rng.int(heroIndex) : -1;
  const opener: Position | null = openerIndex < 0 ? null : positionOf(order[openerIndex], 0, seats);
  const chart = opener ? facingOpenChart(position, opener, seats)! : openingChart(position, seats)!;
  const moveOf = (c: number) => chartMove(chart, c);
  const { cell, edge } = interestingCell(moveOf, rng);
  const move = moveOf(cell);
  const size = opener === 'SB' ? 3 : 2.5;
  const labels: Record<Move, string> = {
    raise: chart.raiseLabel,
    call: `Suivre ${fr(size)} bb`,
    fold: 'Se coucher',
  };
  const moves: Move[] = opener ? ['fold', 'call', 'raise'] : ['fold', 'raise'];
  const name = namedHand(cell);
  const advice = {
    raise: opener ? 'de sur-relancer' : 'd’ouvrir',
    call: 'de suivre',
    fold: 'de se coucher',
  }[move];
  return {
    ...base,
    difficulty: edge ? (opener ? 4 : 3) : opener ? 2 : 1,
    concepts: [opener ? (position === 'BB' ? 'defense-blindes' : 'sur-relance') : 'ouverture'],
    title: opener ? 'Face à une ouverture' : 'Ouvrir ou se coucher',
    prompt: opener
      ? `Votre place : ${PLACES[position][0]}. ${PLACES[opener][1]} ouvre à ${fr(size)} bb, les autres se couchent. Que faites-vous avec ${name} ?`
      : `Votre place : ${PLACES[position][0]}. ${position === 'UTG' ? 'Personne n’a encore parlé' : 'Tout le monde s’est couché avant vous'}. Que faites-vous avec ${name} ?`,
    hole: cardsToString(dealCell(cell, rng)),
    facts: [
      ['Position', position],
      ['Tapis', '100 bb'],
    ],
    choices: moves.map((m) => {
      const verdict = verdictNear(cell, m, moveOf);
      return {
        label: labels[m],
        action: m,
        verdict,
        why:
          verdict === 'best'
            ? 'C’est l’action de la charte.'
            : verdict === 'ok'
              ? 'La charte préfère une autre action, mais cette main est à la frontière : l’écart est faible.'
              : `Loin de la frontière : la charte recommande ${advice}.`,
      };
    }),
    // Le titre d'une charte nomme les places par leur sigle ; à l'ouverture, l'énoncé a déjà dit laquelle.
    explanation: `${opener ? `${chart.title} : la` : 'La'} charte recommande ${advice} avec cette main. ${chart.note}`,
    assumptions: [
      CHART_ASSUMPTIONS,
      'Charte heuristique écrite pour ce projet, pas une sortie de solveur.',
    ],
    lessons: [
      opener ? (position === 'BB' ? 'defendre-sa-blinde' : 'sur-relancer') : 'choisir-ses-mains',
    ],
    basis: 'heuristique',
    street: 'preflop',
    position,
    stack: 100,
  };
}

function shortStack(rng: Rng): Draft {
  const solution = pick(
    PUSH_FOLD.filter((s) => s.stack >= 4),
    rng,
  );
  const pushing = rng.next() < 0.5;
  const range = pushing ? solution.push : solution.call;
  const active: Move = pushing ? 'raise' : 'call';
  const moveOf = (c: number): Move => (range[c] >= 0.5 ? active : 'fold');
  const { cell, edge } = interestingCell(moveOf, rng);
  const name = cellName(cell);
  const mixed = range[cell] > 0 && range[cell] < 1;
  const verb = pushing ? 'mettre à tapis' : 'suivre';
  const label: Partial<Record<Move, string>> = {
    fold: 'Se coucher',
    [active]: pushing ? 'Tapis' : 'Suivre le tapis',
  };
  return {
    ...base,
    difficulty: edge ? 4 : 2,
    concepts: ['tapis-court'],
    title: 'Tapis court en tête-à-tête',
    prompt: pushing
      ? `Tête-à-tête, ${solution.stack} bb chacun. Vous êtes au bouton avec ${name} : tapis ou se coucher ?`
      : `Tête-à-tête, ${solution.stack} bb chacun. Le bouton met à tapis. Vous êtes en grosse blinde avec ${name} : suivre ou se coucher ?`,
    hole: cardsToString(dealCell(cell, rng)),
    facts: [['Tapis effectif', `${solution.stack} bb`]],
    choices: (['fold', active] as Move[]).map((m) => {
      const verdict = mixed ? (moveOf(cell) === m ? 'best' : 'ok') : verdictNear(cell, m, moveOf);
      return {
        label: label[m]!,
        action: m,
        verdict,
        why:
          verdict === 'best'
            ? 'C’est l’action de l’équilibre calculé.'
            : verdict === 'ok'
              ? 'Main à la frontière de l’équilibre : la perte moyenne est faible.'
              : 'L’équilibre fait nettement l’inverse avec cette main.',
      };
    }),
    explanation: `À ${solution.stack} bb, l’équilibre choisit de ${moveOf(cell) === 'fold' ? 'se coucher' : verb} avec ${name}${mixed ? `, à une fréquence de ${fr(range[cell] * 100, 0)} % pour ${verb}` : ''}.`,
    assumptions: [
      PUSH_FOLD_GAME,
      'Solution calculée pour ce jeu simplifié. Elle ne tient pas compte des autres tailles de mise.',
    ],
    lessons: ['jouer-un-tapis-court'],
    basis: 'solveur',
    street: 'preflop',
    position: pushing ? 'BTN' : 'BB',
    stack: solution.stack,
  };
}

const MAKERS: Record<GeneratedKind, (rng: Rng) => Draft> = {
  cote: potOdds,
  outs,
  abattage: showdown,
  'meilleure-main': bestHand,
  combos,
  preflop: preflopChart,
  'tapis-court': shortStack,
};
export const GENERATED_KINDS = Object.keys(MAKERS) as GeneratedKind[];

/** Même type et même graine : même question. */
export function generateQuestion(kind: GeneratedKind, seed: string): Question {
  const id = `gen:${kind}:${seed}`;
  const draft = MAKERS[kind](rngFrom(id));
  if (draft.hole) parseCards(draft.hole + (draft.rival ?? '') + (draft.board ?? ''));
  return { id, kind, ...draft };
}
