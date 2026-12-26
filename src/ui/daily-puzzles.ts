import type { PuzzleStep } from '../strategy/puzzle.ts';
import { stepSeeds, type Step } from '../training/daily.ts';
import type { PuzzleMode } from '../training/puzzles.ts';
import { puzzleService } from './puzzles.ts';

export type PuzzleItem = Extract<Step, { type: 'puzzle' }>;
export interface Drawn {
  step: PuzzleStep;
  mode: PuzzleMode;
  version: string;
}

/** Coup d'une étape de la séance : le même toute la journée. Se prépare d'avance, puis se relit. */
export async function drawStep(day: number, at: number, item: PuzzleItem): Promise<Drawn> {
  const service = puzzleService();
  const version = await service.version;
  if (item.mode === 'jour')
    return { step: await service.daily(day, 'melange'), mode: 'jour', version };
  if (item.mode === 'erreurs' && item.version === version) {
    const step = await service.open(item);
    if (step) return { step, mode: 'erreurs', version };
  }
  // Ce coup n'existe plus dans cette version : un autre du même scénario le remplace.
  const step = await service.first(
    `seance-${day}-${at}-${item.scene}`,
    stepSeeds(day, at, item.scene),
  );
  return { step, mode: item.mode === 'erreurs' ? 'faiblesses' : item.mode, version };
}
