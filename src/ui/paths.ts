import type { Filters } from '../training/bank.ts';

export const drillPath = (f: Partial<Filters>): string =>
  `/exercices/serie?f=${encodeURIComponent(JSON.stringify(f))}`;
