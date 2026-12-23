import type { Scenario } from '../../domain/scenario.ts';
import { COTE } from './cote.ts';
import { FLOP_SPOTS } from './flop.ts';
import { PREFLOP_SPOTS } from './preflop.ts';
import { RIVER_SPOTS } from './riviere.ts';
import { TURN_SPOTS } from './turn.ts';

export const SCENARIOS: Scenario[] = [
  ...PREFLOP_SPOTS,
  ...COTE,
  ...FLOP_SPOTS,
  ...TURN_SPOTS,
  ...RIVER_SPOTS,
];
export const scenarioById = (id: string): Scenario | undefined =>
  SCENARIOS.find((s) => s.id === id);
