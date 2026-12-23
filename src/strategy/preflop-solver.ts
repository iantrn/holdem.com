import { cellCombos, CELLS, formatRange, parseRange, type Range } from './ranges.ts';
import { openingChart } from './charts.ts';
import type { Seat } from './solver.ts';

/**
 * Le coup entier à deux joueurs, résolu d'avance par `scripts/compute-preflop-solver.ts` : trop long pour
 * une seconde, instantané à lire. Montants en centièmes de grosse blinde.
 */
export interface PreflopSpot {
  id: string;
  group: 'tete-a-tete' | 'table';
  /** Tapis de chacun au départ. */
  stack: number;
  /** Nom des joueurs 0 et 1. Le joueur 0 a parlé ou parle le premier avant le flop. */
  names: [string, string];
  /** Joueur qui parle le premier après le flop. */
  first: Seat;
  /** Mises forcées de chacun, et argent laissé par les autres joueurs. */
  blinds: [number, number];
  dead: number;
  /** Ouverture déjà faite par le joueur 0, avec sa range. */
  opened?: { to: number; range: string };
  /** Totaux d'ouverture et multiples des relances suivantes, si l'arbre part des blindes. */
  opens: number[];
  isos: number[];
  reraises: number[][];
}

const headsUp = (bb: number): PreflopSpot => ({
  id: `tete-a-tete-${bb}`,
  group: 'tete-a-tete',
  stack: bb * 100,
  names: ['Petite blinde', 'Grosse blinde'],
  first: 1,
  blinds: [50, 100],
  dead: 0,
  opens: [bb <= 30 ? 200 : 250],
  isos: [bb <= 30 ? 300 : 350],
  reraises: bb <= 40 ? [[3], [2.2]] : [[4], [2.3], [2.2]],
});

const BLIND: Record<string, number> = { SB: 50, BB: 100 };
/** Le défenseur parle avant l'ouvreur après le flop s'il est dans les blindes. */
const facing = (
  opener: 'UTG' | 'HJ' | 'CO' | 'BTN',
  defender: 'BTN' | 'SB' | 'BB',
): PreflopSpot => ({
  id: `${defender}-face-${opener}`.toLowerCase(),
  group: 'table',
  stack: 10_000,
  names: [opener, defender],
  first: defender === 'BTN' ? 0 : 1,
  blinds: [0, BLIND[defender] ?? 0],
  dead: 150 - (BLIND[defender] ?? 0),
  opened: { to: 250, range: openingChart(opener, 6)!.raise },
  opens: [],
  isos: [],
  reraises: defender === 'BTN' ? [[3], [2.5], [2.2]] : [[4.4], [2.3], [2.2]],
});

export const PREFLOP_SPOTS: PreflopSpot[] = [
  ...[15, 20, 30, 40, 60, 100, 150, 200].map(headsUp),
  facing('UTG', 'BB'),
  facing('HJ', 'BB'),
  facing('CO', 'BB'),
  facing('BTN', 'BB'),
  facing('CO', 'SB'),
  facing('BTN', 'SB'),
  facing('UTG', 'BTN'),
  facing('CO', 'BTN'),
  {
    ...headsUp(100),
    id: 'sb-contre-bb',
    group: 'table',
    names: ['SB', 'BB'],
    first: 0,
    opens: [300],
    isos: [350],
    reraises: [[3], [2.5], [2.2]],
  },
];

export interface PreflopMove {
  type: 'fold' | 'check' | 'call' | 'bet';
  /** Total misé, pour une mise. */
  to: number;
  child: number;
  /** Par type de main : fréquence en millièmes, gain moyen depuis le début du coup. */
  play: number[];
  /** `null` : action écartée d'entrée, elle perd trop, ou main qui n'arrive jamais ici. */
  gain: (number | null)[];
}
export interface PreflopNode {
  kind: 'action' | 'fold' | 'showdown' | 'flop';
  put: [number, number];
  player?: Seat;
  moves?: PreflopMove[];
}
/**
 * Erreur type d'un gain par main, en centièmes de bb : écart mesuré entre deux calculs de « la grosse
 * blinde face au bouton » faits sur deux jeux de flops indépendants, 26 et 39.
 */
export const GAIN_ERROR = 10;

export interface PreflopSolution {
  /** Itérations, flops représentatifs, et écart à l'équilibre du jeu limité à ces flops. */
  rounds: number;
  flops: number;
  inside: number;
  /**
   * Contrôle sur d'autres flops, tirés au hasard : ce que gagnerait en plus par coup un adversaire parfait
   * avant le flop, entre une borne basse et une borne haute.
   */
  checked: number;
  gap: [number, number];
  /** Gain moyen de chaque joueur. */
  values: [number, number];
  nodes: PreflopNode[];
}
/** Un point du coup : le nœud, la part de chaque main encore présente, le dernier relanceur. */
export interface PreflopPlace {
  node: PreflopNode;
  reach: [Range, Range];
  raiser: Seat | null;
}

/** Où mène une suite d'actions. */
export function follow(
  spot: PreflopSpot,
  solution: PreflopSolution,
  path: readonly number[],
): PreflopPlace {
  const all = () => new Array<number>(CELLS).fill(1);
  const reach: [Range, Range] = [spot.opened ? parseRange(spot.opened.range) : all(), all()];
  let node = solution.nodes[0];
  let raiser: Seat | null = spot.opened ? 0 : null;
  for (const a of path) {
    const move = node.moves![a];
    if (move.type === 'bet') raiser = node.player!;
    reach[node.player!] = reach[node.player!].map((x, c) => (x * move.play[c]) / 1000);
    node = solution.nodes[move.child];
  }
  return { node, reach, raiser };
}

/** Fréquence et gain moyen de chaque action, sur les mains qui arrivent ici. `NaN` : jamais jouée. */
export function preflopSummary(
  node: PreflopNode,
  range: Range,
): { frequency: number; gain: number }[] {
  const total = range.reduce((s, w, c) => s + w * cellCombos(c), 0);
  return node.moves!.map((m) => {
    let [played, sum] = [0, 0];
    range.forEach((w, c) => {
      const x = (w * cellCombos(c) * m.play[c]) / 1000;
      played += x;
      sum += x * ((m.gain[c] ?? 0) + node.put[node.player!]);
    });
    return { frequency: played / total, gain: played > total * 5e-4 ? sum / played : NaN };
  });
}

/** Le flop qui s'ouvre au bout d'une ligne, prêt pour le solveur d'après flop. */
export function flopQuestion(
  spot: PreflopSpot,
  { node, reach, raiser }: PreflopPlace,
): { hors: string; en: string; pot: number; tapis: number; relanceur: string } {
  const ranges = reach.map((r) => {
    const top = Math.max(...r);
    // Sous un centième, une main ne pèse plus rien mais alourdirait le calcul.
    return formatRange(r.map((x) => (x / top < 0.01 ? 0 : Math.round((x / top) * 100) / 100)));
  });
  return {
    hors: ranges[spot.first],
    en: ranges[1 - spot.first],
    pot: node.put[0] + node.put[1] + spot.dead,
    tapis: spot.stack - node.put[0],
    relanceur: raiser === null ? 'aucun' : raiser === spot.first ? 'hors' : 'en',
  };
}
