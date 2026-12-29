import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { HandRecord } from '../domain/record.ts';
import type { Filters } from '../training/bank.ts';
import type { Decision } from '../training/decisions.ts';
import type { Choice, PuzzleAttempt, PuzzleRun } from '../training/puzzles.ts';
import type { ReviewCard } from '../training/srs.ts';
import type { Attempt } from '../training/stats.ts';
import type { StreetSolution } from '../workers/street.ts';

export interface Settings {
  theme: 'auto' | 'clair' | 'sombre';
  /** Quatre couleurs distinguent mieux les cartes ; deux couleurs suivent la tradition. */
  deck: 'quatre' | 'deux';
  motion: 'auto' | 'reduit';
  textSize: 'normal' | 'grand';
  /** Raccourcis d'une seule touche. Ils gênent la commande vocale : on peut les couper. */
  shortcuts: 'actifs' | 'inactifs';
}
export const DEFAULT_SETTINGS: Settings = {
  theme: 'sombre',
  deck: 'quatre',
  motion: 'auto',
  textSize: 'normal',
  shortcuts: 'actifs',
};

export interface LessonProgress {
  id: string;
  /** Dernier bloc atteint, pour reprendre. */
  block: number;
  completedAt: number | null;
  /** Meilleur score au quiz, de 0 à 1. */
  bestScore: number | null;
  bookmarked: boolean;
  updatedAt: number;
}

interface Item {
  id: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}
export interface SavedRange extends Item {
  name: string;
  range: string;
  notes: string;
  /** Copiée de la bibliothèque : adresse de la décision, et range d'origine. */
  source?: { path: string; range: string };
}
export interface Note extends Item {
  title: string;
  body: string;
}
export interface DrillSet extends Item {
  name: string;
  filters: Filters;
}
/** Règles de mise d'une question au solveur, telles que saisies. */
export interface QuestionTree {
  /** Hors de position, puis en position : pourcentages du pot par rue. */
  sizes: [QuestionSizes, QuestionSizes];
  /** Vrai si chaque joueur a ses propres tailles. */
  split: boolean;
  allIn: boolean;
  donk: boolean;
  maxRaises: number;
}
export interface QuestionSizes {
  bets: [string, string, string];
  raises: [string, string, string];
}
export interface Question {
  board: string;
  oop: string;
  ip: string;
  pot: string;
  stack: string;
  /** Prélèvement en % du pot, et son plafond en bb. */
  rake: string;
  cap: string;
  /** Dernier relanceur avant le flop : hors de position, en position, ou personne. */
  raiser: 'hors' | 'en' | 'aucun';
  tree: QuestionTree;
}
export interface SavedSolution extends Item {
  name: string;
  question: Question;
  mode: { type: 'seconde' } | { type: 'complet'; target: number };
  seconds: number;
  /** Résultat. Absent après un import : la question se recalcule à l'ouverture. */
  street?: StreetSolution | undefined;
}
export interface RushRun {
  id?: number;
  at: number;
  correct: number;
  answered: number;
}
export type StoredHand = HandRecord & { updatedAt: number };

export interface Schema extends DBSchema {
  kv: { key: 'settings' | 'rating' | 'chartes' | 'cotes-puzzles' | InterfaceKey; value: unknown };
  lessons: { key: string; value: LessonProgress; indexes: { updatedAt: number } };
  attempts: { key: number; value: Attempt; indexes: { at: number; questionId: string } };
  reviews: { key: string; value: ReviewCard; indexes: { due: number } };
  hands: { key: string; value: StoredHand; indexes: { createdAt: number } };
  ranges: { key: string; value: SavedRange; indexes: { createdAt: number } };
  notes: { key: string; value: Note; indexes: { createdAt: number } };
  sets: { key: string; value: DrillSet; indexes: { createdAt: number } };
  solutions: { key: string; value: SavedSolution; indexes: { createdAt: number } };
  rushes: { key: number; value: RushRun; indexes: { at: number } };
  puzzles: { key: string; value: PuzzleAttempt; indexes: { at: number } };
  puzzleRuns: { key: string; value: PuzzleRun; indexes: { at: number } };
  decisions: { key: string; value: Decision; indexes: { at: number } };
}

/**
 * Confort d'interface, hors export : main en cours, réglages de table, type de puzzles choisi, mains à deux
 * les plus coûteuses, séance du jour en cours.
 */
export type InterfaceKey = 'partie' | 'table' | 'puzzles' | 'duels' | 'seance';
export interface PuzzleSettings {
  choice: Choice;
  minutes: 3 | 5;
}

export const DB_NAME = 'holdem-solo';
export const DB_VERSION = 5;
export const STORES = [
  'kv',
  'lessons',
  'attempts',
  'reviews',
  'hands',
  'ranges',
  'notes',
  'sets',
  'solutions',
  'rushes',
  'puzzles',
  'puzzleRuns',
  'decisions',
] as const;

let connection: Promise<IDBPDatabase<Schema>> | null = null;

export function db(): Promise<IDBPDatabase<Schema>> {
  connection ??= openDB<Schema>(DB_NAME, DB_VERSION, {
    upgrade(d, oldVersion, _newVersion, tx) {
      if (oldVersion < 1) {
        d.createObjectStore('kv');
        d.createObjectStore('lessons', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
        d.createObjectStore('attempts', { keyPath: 'id', autoIncrement: true }).createIndex(
          'at',
          'at',
        );
        d.createObjectStore('reviews', { keyPath: 'questionId' }).createIndex('due', 'due');
        for (const name of ['hands', 'ranges', 'notes', 'sets'] as const)
          d.createObjectStore(name, { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
        d.createObjectStore('rushes', { keyPath: 'id', autoIncrement: true }).createIndex(
          'at',
          'at',
        );
      }
      if (oldVersion < 2) tx.objectStore('attempts').createIndex('questionId', 'questionId');
      if (oldVersion < 3)
        d.createObjectStore('solutions', { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
      if (oldVersion < 4)
        for (const name of ['puzzles', 'puzzleRuns'] as const)
          d.createObjectStore(name, { keyPath: 'id' }).createIndex('at', 'at');
      if (oldVersion < 5)
        d.createObjectStore('decisions', { keyPath: 'id' }).createIndex('at', 'at');
    },
    // Un autre onglet passe à une version plus récente : on libère la base au lieu de le bloquer.
    blocking: (_current, _blocked, event) => {
      (event.target as IDBDatabase).close();
      connection = null;
    },
    terminated: () => {
      connection = null;
    },
  });
  connection.catch(() => (connection = null));
  return connection;
}

/** Ferme la connexion (tests). */
export async function closeDb(): Promise<void> {
  const current = connection;
  connection = null;
  (await current)?.close();
}

const CHANGE = 'holdem-solo-donnees';
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANGE);
const listeners = new Set<() => void>();
const notifyLocal = () => listeners.forEach((l) => l());
channel?.addEventListener('message', notifyLocal);

/** Prévient les écrans de cet onglet et des autres. */
export function notifyChange(): void {
  notifyLocal();
  channel?.postMessage(1);
}
export function onChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
