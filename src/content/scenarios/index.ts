import type { Scenario } from '../../domain/scenario.ts';
import { COTE } from './cote.ts';

export const SCENARIOS: Scenario[] = [...COTE];
export const scenarioById = (id: string): Scenario | undefined =>
  SCENARIOS.find((s) => s.id === id);
