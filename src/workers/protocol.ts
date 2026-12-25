import type { HandRecord, HandSetup } from '../domain/record.ts';
import type { Action } from '../domain/hand.ts';
import type { Advice } from '../strategy/advice.ts';
import type { BotId } from '../strategy/bots.ts';
import type { EquityResult } from '../strategy/equity.ts';
import type { Review } from '../strategy/review.ts';

export interface EquityJob {
  /** Une main précise ou une range par joueur. */
  hands: string[];
  board: string;
  samples?: number | undefined;
  seed?: string | undefined;
  method?: 'exact' | 'sampled' | undefined;
}

export type Position = Pick<HandRecord, 'setup' | 'actions'>;

/** Travaux confiés au worker : entrée et résultat. */
export interface Jobs {
  equity: { input: EquityJob; output: EquityResult };
  /** Décision d'un bot. `setup` ne contient que les cartes que sa place voit. */
  bot: { input: Position & { bot: BotId; seed: string }; output: Action };
  /** Conseil pour la place qui doit parler. */
  advice: { input: Position & { seed: string }; output: Advice };
  /** Complète une situation : mains adverses tirées des ranges estimées, puis tableau. */
  complete: { input: Position & { hero: number; seed: string }; output: HandSetup };
  review: { input: Pick<HandRecord, 'setup' | 'actions' | 'hero'>; output: Review };
}
export type JobName = keyof Jobs;
export type Handlers = { [K in JobName]: (input: Jobs[K]['input']) => Jobs[K]['output'] };

/** Un message par travail : son nom décide du type de son entrée, puis de sa sortie. */
export type Request<K extends JobName = JobName> = {
  [P in K]: { id: number; name: P; input: Jobs[P]['input'] };
}[K];
export type Result<K extends JobName = JobName> = {
  [P in K]: { id: number; name: P; output: Jobs[P]['output'] };
}[K];
export type Response = Result | { id: number; error: string };
