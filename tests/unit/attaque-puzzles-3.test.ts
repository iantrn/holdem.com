import { it } from 'vitest';
import { legalPuzzles } from './attaque.ts';

it('chaque puzzle est un coup permis, au jeton près, partie 3 sur 3', { timeout: 120_000 }, () =>
  legalPuzzles(2, 3),
);
