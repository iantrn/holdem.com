import type { Card } from '../../domain/cards.ts';
import type { FlopSpot, FlopTable } from '../../strategy/flop-table.ts';
import type { PreflopTable, TableFile } from '../../strategy/preflop-table.ts';

export interface TableIndex {
  /** Change avec le contenu des tables : une nouvelle version vide l'ancien cache. */
  version: string;
  preflop: TableFile[];
  flops: FlopSpot[];
}
/** D'où viennent les tables : le réseau et le cache dans l'application, le disque dans les tests. */
export interface Library {
  index: () => Promise<TableIndex>;
  preflop: (file: TableFile) => Promise<PreflopTable>;
  /** `null` : ce flop n'est pas dans la table. */
  flop: (spot: FlopSpot, flop: readonly Card[]) => Promise<FlopTable | null>;
}

/** La même bibliothèque, qui compte le temps passé à l'attendre. */
export function timed(library: Library, now: () => number) {
  const clock = { waited: 0 };
  const load = async <T>(work: Promise<T>): Promise<T> => {
    const from = now();
    const x = await work;
    clock.waited += now() - from;
    return x;
  };
  const read: Library = {
    index: () => load(library.index()),
    preflop: (file) => load(library.preflop(file)),
    flop: (spot, flop) => load(library.flop(spot, flop)),
  };
  return { read, clock };
}
