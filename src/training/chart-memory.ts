import { chartRanges, CHART_VERSION, type Chart } from '../strategy/charts.ts';
import { cellCombos, CELLS, emptyRange } from '../strategy/ranges.ts';

/** Action peinte sur chaque case. */
export type ChartMove = 'raise' | 'call' | 'fold';

/** Action de la charte pour une case. */
export function chartMove(chart: Chart, cell: number): ChartMove {
  const { raise, call } = chartRanges(chart);
  return raise[cell] ? 'raise' : call[cell] ? 'call' : 'fold';
}

/** right : bonne action. missed : à jouer, laissée vide. extra : à coucher. wrong : autre action. */
export const OUTCOMES = ['right', 'missed', 'extra', 'wrong'] as const;
export type Outcome = (typeof OUTCOMES)[number];

export interface ChartCheck {
  /** Une grille de 0 et de 1 par cas. */
  cells: Record<Outcome, number[]>;
  /** Combinaisons de chaque cas. */
  combos: Record<Outcome, number>;
  /**
   * Combinaisons justes sur celles qui sont jouées dans la charte ou dans la copie, de 0 à 1.
   * Les mains couchées des deux côtés ne comptent pas : une grille vide vaudrait sinon une bonne note.
   */
  overlap: number;
}

export function checkChart(chart: Chart, painted: readonly ChartMove[]): ChartCheck {
  const cells = Object.fromEntries(OUTCOMES.map((o) => [o, emptyRange()])) as ChartCheck['cells'];
  const combos = { right: 0, missed: 0, extra: 0, wrong: 0 };
  for (let cell = 0; cell < CELLS; cell++) {
    const [asked, given] = [chartMove(chart, cell), painted[cell]];
    if (asked === 'fold' && given === 'fold') continue;
    const outcome: Outcome =
      asked === given
        ? 'right'
        : given === 'fold'
          ? 'missed'
          : asked === 'fold'
            ? 'extra'
            : 'wrong';
    cells[outcome][cell] = 1;
    combos[outcome] += cellCombos(cell);
  }
  const total = combos.right + combos.missed + combos.extra + combos.wrong;
  return { cells, combos, overlap: combos.right / total };
}

/** Meilleure copie d'une charte. Une charte modifiée change de version : l'ancien score ne vaut plus. */
export interface ChartScore {
  overlap: number;
  at: number;
  version: number;
}
export type ChartScores = Partial<Record<string, ChartScore>>;

export const currentScore = (
  scores: ChartScores | undefined,
  id: string,
): ChartScore | undefined => (scores?.[id]?.version === CHART_VERSION ? scores[id] : undefined);
