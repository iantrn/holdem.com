import type { EquityResult } from '../strategy/equity.ts';

export interface EquityJob {
  /** Une main précise ou une range par joueur. */
  hands: string[];
  board: string;
  samples?: number;
  seed?: string;
  method?: 'exact' | 'sampled';
}

/** Travaux confiés au worker : entrée et résultat. */
export interface Jobs {
  equity: { input: EquityJob; output: EquityResult };
}
export type JobName = keyof Jobs;
export type Handlers = { [K in JobName]: (input: Jobs[K]['input']) => Jobs[K]['output'] };

export interface Request {
  id: number;
  name: JobName;
  input: unknown;
}
export type Response = { id: number; output: unknown } | { id: number; error: string };
