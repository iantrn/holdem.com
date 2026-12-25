/**
 * Mêmes graines, mêmes puzzles : compare le module WebAssembly au calcul natif, texte à texte.
 * `npm run puzzles:compare` (`-- --graines 200`, `-- --scenario barrel`). Demande Rust.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadPuzzles } from '../src/workers/puzzle-module.ts';
import { FLOP_LINES, SCENES } from '../src/strategy/puzzle.ts';

const option = (name: string, fallback: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? fallback : (process.argv[at + 1] ?? fallback);
};
const MASK = (1n << 64n) - 1n;
const FNV = 0xcbf29ce484222325n;
const mix = (h: bigint, x: bigint) => ((h ^ x) * 0x100000001b3n) & MASK;

/** Même parcours que `puzzles controler` : des réponses variées, puis la suite de la solution. */
async function prints(scene: number, seeds: number): Promise<string> {
  const m = await loadPuzzles(readFileSync('src/workers/puzzle.wasm'));
  FLOP_LINES.forEach((id, i) => {
    const file = `solver/target/puzzles/pret/${id}.flops`;
    if (existsSync(file) && !m.flops(i, readFileSync(file))) throw new Error(`${file} illisible`);
  });
  m.preflop(readFileSync('solver/target/puzzles/pret/preflop.bin'));
  let all = FNV;
  for (let seed = 0; seed < seeds; seed++) {
    let text: string | number | null = m.open(scene, seed);
    if (typeof text === 'number') continue;
    let hash = FNV;
    const path: number[] = [];
    while (text !== null) {
      for (const b of Buffer.from(text)) hash = mix(hash, BigInt(b));
      const { ask } = JSON.parse(text) as { ask?: { options: { next: number }[] } };
      if (!ask) break;
      path.push(ask.options[(Math.floor(seed / 10) + path.length) % ask.options.length].next);
      text = m.step(path);
    }
    all = mix(all, hash);
  }
  return all.toString(16).padStart(16, '0');
}

if (isMainThread) {
  const seeds = Number(option('graines', '100'));
  const only = option('scenario', '');
  const jobs = SCENES.flatMap((s, i) => (!only || s.id === only ? [{ id: s.id, scene: i }] : []));
  let bad = 0;
  const work = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { id, scene } = job;
      const native = new Promise<string>((done, fail) => {
        const args = ['controler', '--scenario', id, '--graines', String(seeds), '--mains', '1'];
        const p = spawn('target/release/puzzles', [...args, '--fils', '1', '--empreinte'], {
          cwd: 'solver',
        });
        let out = '';
        p.stdout.on('data', (d) => (out += String(d)));
        p.on('error', fail);
        p.on('close', () => done(/empreinte (\w+)/.exec(out)?.[1] ?? out));
      });
      const module = new Promise<string>((done, fail) => {
        const w = new Worker(new URL(import.meta.url), { workerData: { scene, seeds } });
        w.on('message', done);
        w.on('error', fail);
      });
      const [a, b] = await Promise.all([native, module]);
      console.log(`${id} : ${a === b ? 'identiques' : 'DIFFÉRENTS'} sur ${seeds} graines, ${a}`);
      if (a !== b) bad++;
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.floor(cpus().length / 2)) }, work));
  process.exit(bad ? 1 : 0);
} else {
  const { scene, seeds } = workerData as { scene: number; seeds: number };
  parentPort!.postMessage(await prints(scene, seeds));
}
