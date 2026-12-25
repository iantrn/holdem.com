import { AFTER_TABLES, FLOP_LINES } from '../strategy/puzzle.ts';
import { appFile } from './app-file.ts';
import url from './puzzle.wasm?url';
import { loadPuzzles, MISSING_TABLE, type PuzzleModule } from './puzzle-module.ts';
import type { PuzzleReply, PuzzleRequest } from './puzzle-messages.ts';
import { tableFiles } from './table-files.ts';

declare const self: DedicatedWorkerGlobalScope;
const send = (m: PuzzleReply) => self.postMessage(m);

let module: Promise<PuzzleModule> | undefined;
/** Fin du chargement des tables de flops, qui suit celui du préflop. */
let flops: Promise<void> = Promise.resolve();
/** Puzzle tenu par le module. */
let current = '';

function start(base: string, needsFlops: boolean): void {
  const read = tableFiles(base, 'tables/puzzles');
  const index = read('index.json').then(
    (bytes) => (JSON.parse(new TextDecoder().decode(bytes)) as { version: string }).version,
  );
  module = Promise.all([appFile(url).then((r) => r.arrayBuffer()), index]).then(async ([bytes]) => {
    const m = await loadPuzzles(bytes);
    if (!m.preflop(await read('preflop.bin.tab'))) throw new Error('Table préflop illisible.');
    return m;
  });
  void module.then(
    async (m) => send({ type: 'pret', version: `${m.version}-${await index}` }),
    (e: unknown) => send({ type: 'panne', error: e instanceof Error ? e.message : String(e) }),
  );
  if (!needsFlops) return;
  // Une ligne à la fois : la première suffit pour commencer à jouer. Une ligne qui ne vient pas n'arrête
  // pas les autres : elle est redemandée ensuite.
  flops = module.then(async (m) => {
    let missing = [...AFTER_TABLES.keys()];
    let reason: unknown;
    for (const wait of [0, 2000, 8000, 20_000]) {
      if (wait) await new Promise((done) => setTimeout(done, wait));
      const lost: number[] = [];
      for (const i of missing) {
        try {
          if (!m.flops(i, await read(`${AFTER_TABLES[i]}.tab`)))
            throw new Error('Table de flops illisible.');
          send({ type: 'ligne', line: i });
        } catch (e) {
          reason = e;
          lost.push(i);
        }
      }
      missing = lost;
      if (!missing.length) return;
    }
    // Sans aucune ligne, rien d'après le flop ne peut se jouer.
    if (FLOP_LINES.every((_, i) => missing.includes(i))) throw reason;
  });
  flops.catch((e: unknown) =>
    send({ type: 'sans-flops', error: e instanceof Error ? e.message : String(e) }),
  );
}

async function answer(data: Extract<PuzzleRequest, { type: 'poser' }>): Promise<PuzzleReply> {
  const { id, scene, seed, path, whole } = data;
  const m = await module!;
  const key = `${scene}:${seed}`;
  if (current !== key) {
    current = '';
    let text = m.open(scene, seed);
    if (text === MISSING_TABLE && whole) {
      // Ce puzzle-là est attendu, pas un autre : on patiente jusqu'à sa table.
      await flops;
      text = m.open(scene, seed);
    }
    if (typeof text === 'number') return { type: 'rejet', id, reason: text };
    current = key;
    if (!path.length) return { type: 'puzzle', id, text };
  }
  const text = m.step(path);
  if (text === null) throw new Error('Suite impossible.');
  return { type: 'puzzle', id, text };
}

let queue: Promise<unknown> = Promise.resolve();
self.addEventListener('message', ({ data }: MessageEvent<PuzzleRequest>) => {
  if (data.type === 'ouvrir') return start(data.base, data.flops);
  queue = queue.then(async () => {
    try {
      send(await answer(data));
    } catch (e) {
      send({ type: 'echec', id: data.id, error: e instanceof Error ? e.message : String(e) });
    }
  });
});
