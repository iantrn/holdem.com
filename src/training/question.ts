import type { ActionType, Position, Street } from '../domain/hand.ts';
import type { Concept, Scenario, Verdict } from '../domain/scenario.ts';

export const QUESTION_KINDS = [
  'spot',
  'preflop',
  'cote',
  'outs',
  'abattage',
  'meilleure-main',
  'combos',
  'tapis-court',
] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];
export type GeneratedKind = Exclude<QuestionKind, 'spot'>;

/** Nature de la correction : voir docs/product/PRODUCT.md. */
export type Basis = 'exact' | 'heuristique' | 'solveur';

export interface Choice {
  label: string;
  verdict: Verdict;
  why: string;
  /** Action de poker, quand le choix en est une. */
  action?: ActionType;
}

/** Question prête à afficher. Son identifiant suffit à la reconstruire. */
export interface Question {
  id: string;
  kind: QuestionKind;
  difficulty: 1 | 2 | 3 | 4 | 5;
  concepts: Concept[];
  title: string;
  prompt: string;
  scenario?: Scenario;
  hole?: string;
  rival?: string;
  board?: string;
  /** Données chiffrées affichées avec la question. */
  facts: [label: string, value: string][];
  choices: Choice[];
  explanation: string;
  assumptions: string[];
  lessons: string[];
  basis: Basis;
  street: Street | null;
  position: Position | null;
  /** Tapis effectif en bb. */
  stack: number | null;
}

export const SCORES: Record<Verdict, number> = { best: 1, ok: 0.75, mistake: 0 };
