import type { Card } from '../domain/cards.ts';
import { canonicalFlop, decodeFlop, flopKey } from '../strategy/flop-table.ts';
import { PREFLOP_SPOTS, type PreflopSolution } from '../strategy/preflop-solver.ts';
import {
  decodeRing,
  fromDuel,
  type PreflopTable,
  type TableFile,
} from '../strategy/preflop-table.ts';
import type { Library, TableIndex } from './study.ts';

/** Coups entiers à deux, déjà livrés avec l'application. */
const DUELS: TableFile[] = PREFLOP_SPOTS.filter((s) => s.group === 'tete-a-tete').map((s) => ({
  id: s.id,
  kind: 'preflop',
  format: 'cash',
  players: 2,
  stack: s.stack,
  bytes: 0,
}));

/** Garde les derniers résultats d'un chargement. Un échec n'est pas gardé. */
function recent<T>(most: number, make: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const kept = new Map<string, Promise<T>>();
  return (key) => {
    const hit = kept.get(key);
    kept.delete(key);
    const value = hit ?? make(key);
    kept.set(key, value);
    if (!hit) value.catch(() => kept.delete(key));
    if (kept.size > most) kept.delete(kept.keys().next().value!);
    return value;
  };
}

/**
 * Tables lues à la demande. `read` : fichier de `public/tables/` décompressé. `duel` : solution à deux.
 */
export function library(
  read: (name: string) => Promise<Uint8Array>,
  duel: (id: string) => Promise<PreflopSolution>,
): Library {
  const index = recent(1, async (name) => {
    const text = new TextDecoder().decode(await read(name));
    const found = JSON.parse(text) as TableIndex;
    return { ...found, preflop: [...DUELS, ...found.preflop] };
  });
  const preflop = recent<PreflopTable>(3, async (id) => {
    const spot = PREFLOP_SPOTS.find((s) => s.id === id);
    return spot ? fromDuel(spot, await duel(id)) : decodeRing(await read(`preflop-${id}.tab`));
  });
  const packs = recent(4, read);
  return {
    index: () => index('index.json'),
    preflop: (file) => preflop(file.id),
    flop: async (spot, flop: readonly Card[]) => {
      const key = flopKey(canonicalFlop(flop).flop);
      const found = spot.packs.find((p) => p.keys.split(' ').includes(key));
      return found ? decodeFlop(await packs(found.file), flop) : null;
    },
  };
}
