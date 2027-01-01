import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { PreflopSolution } from '../../src/strategy/preflop-solver.ts';
import { library } from '../../src/workers/library.ts';
import { call, load } from '../../src/workers/solver-module.ts';
import type { Calculator } from '../../src/workers/solver-session.ts';
import { Missing } from '../../src/workers/table-files.ts';

const bytes = readFileSync('src/workers/solver.wasm');
/** Le module chargé sur place, sans worker. */
export async function calculator(): Promise<Calculator> {
  const module = await load(bytes);
  return {
    call: (name, args = [], input) => {
      try {
        return Promise.resolve(call(module, name, args, input));
      } catch (e) {
        return Promise.reject(e as Error);
      }
    },
    close: () => {},
  };
}

/** Les tables versionnées, lues sur le disque. `missing` : fichiers jamais ouverts, hors ligne. */
export const tables = (missing?: RegExp) =>
  library(
    (name) =>
      missing?.test(name)
        ? Promise.reject(new Missing(name))
        : Promise.resolve(gunzipSync(readFileSync(`public/tables/${name}`))),
    (id) =>
      Promise.resolve(
        JSON.parse(readFileSync(`src/strategy/data/preflop/${id}.json`, 'utf8')) as PreflopSolution,
      ),
  );
