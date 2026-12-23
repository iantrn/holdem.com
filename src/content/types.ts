import type { Concept } from '../domain/scenario.ts';

export interface QuizQuestion {
  prompt: string;
  /** Cartes à montrer, facultatives : « AsKd ». */
  hole?: string;
  board?: string;
  choices: string[];
  /** Index de la bonne réponse. */
  answer: number;
  why: string;
}

/** Dans tout texte, `**mot**` met en gras. Aucun autre balisage. */
export type LessonBlock =
  | { type: 'title'; text: string }
  | { type: 'text'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'key'; text: string }
  | { type: 'cards'; hole?: string; rival?: string; board?: string; caption: string }
  | { type: 'table'; head: string[]; rows: string[][]; caption: string }
  | { type: 'range'; chart?: string; range?: string; caption: string }
  | { type: 'check'; question: QuizQuestion };

/** Affirmation chiffrée d'une leçon, recalculée par les tests avec le moteur d'équité. */
export interface EquityFact {
  claim: string;
  hero: string;
  villain: string;
  board: string;
  /** Équité du héros citée dans le texte. */
  equity: number;
  /** Écart toléré, 0,01 par défaut. */
  tolerance?: number;
}

export interface Lesson {
  id: string;
  title: string;
  /** Une phrase : ce qu'on saura faire. */
  summary: string;
  minutes: number;
  requires: string[];
  concepts: Concept[];
  blocks: LessonBlock[];
  /** Contrôle final, 3 à 5 questions. */
  quiz: QuizQuestion[];
  facts?: EquityFact[];
}

export interface Course {
  id: string;
  title: string;
  level: 'Débutant' | 'Intermédiaire' | 'Avancé';
  summary: string;
  lessons: Lesson[];
}
