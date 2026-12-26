/**
 * Mêmes graines, mêmes puzzles : compare le module WebAssembly au calcul natif, texte à texte.
 * `npm run puzzles:compare` (`-- --graines 200`, `-- --scenario barrel`). Demande Rust.
 * `-- --lots` : graine par graine, contre les lots écrits par `puzzles controler --lots`, sans les
 * recalculer en natif. Reprend où il s'est arrêté (`--fils 3`).
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadPuzzles } from '../src/workers/puzzle-module.ts';
import { AFTER_TABLES, SCENES } from '../src/strategy/puzzle.ts';

const option = (name: string, fallback: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? fallback : (process.argv[at + 1] ?? fallback);
};
const MASK = (1n << 64n) - 1n;
const FNV = 0xcbf29ce484222325n;
const mix = (h: bigint, x: bigint) => ((h ^ x) * 0x100000001b3n) & MASK;

type Module = Awaited<ReturnType<typeof loadPuzzles>>;

async function load(): Promise<Module> {
  const m = await loadPuzzles(readFileSync('src/workers/puzzle.wasm'));
  AFTER_TABLES.forEach((name, i) => {
    const file = `solver/target/puzzles/pret/${name}`;
    if (existsSync(file) && !m.flops(i, readFileSync(file))) throw new Error(`${file} illisible`);
  });
  m.preflop(readFileSync('solver/target/puzzles/pret/preflop.bin'));
  return m;
}

/**
 * Empreinte d'un puzzle, ou null si la graine n'en donne pas. Même parcours que `puzzles controler` : si
 * `whole`, la main est jouée jusqu'au bout, avec des réponses variées puis la suite de la solution.
 */
function print(m: Module, scene: number, seed: number, whole: boolean): bigint | null {
  let text: string | number | null = m.open(scene, seed);
  if (typeof text === 'number') return null;
  let hash = FNV;
  const path: number[] = [];
  while (text !== null) {
    for (const b of Buffer.from(text)) hash = mix(hash, BigInt(b));
    const { ask } = JSON.parse(text) as { ask?: { options: { next: number }[] } };
    if (!ask || !whole) break;
    path.push(ask.options[(Math.floor(seed / 10) + path.length) % ask.options.length].next);
    text = m.step(path);
  }
  return hash;
}

async function prints(scene: number, seeds: number): Promise<string> {
  const m = await load();
  let all = FNV;
  for (let seed = 0; seed < seeds; seed++) {
    const hash = print(m, scene, seed, true);
    if (hash !== null) all = mix(all, hash);
  }
  return all.toString(16).padStart(16, '0');
}

const LOTS = 'solver/target/puzzles/qualif';
const LOT = 500;

/** Compare un lot et garde le verdict : version, graines identiques, graines différentes, puis lesquelles. */
function compareLot(m: Module, file: string): number {
  const [, id, from] = /^(.+)-(\d+)\.txt$/.exec(file)!;
  const [head, ...lines] = readFileSync(`${LOTS}/${file}`, 'utf8').trim().split('\n');
  const native = new Map(
    lines.flatMap((l) => {
      const [seed, hash] = l.split(' ');
      return seed === '!' ? [] : [[Number(seed), hash] as const];
    }),
  );
  const scene = SCENES.findIndex((s) => s.id === id);
  const wrong: number[] = [];
  for (let seed = Number(from); seed < Number(from) + LOT; seed++) {
    const hash = print(m, scene, seed, seed % 10 === 0)
      ?.toString(16)
      .padStart(16, '0');
    if (hash !== native.get(seed)) wrong.push(seed);
  }
  const out = `${LOTS}/${file.replace('.txt', '.wasm')}`;
  writeFileSync(
    `${out}.part`,
    `${head.split(' ')[0]} ${LOT - wrong.length} ${wrong.length} ${wrong.join(' ')}\n`,
  );
  renameSync(`${out}.part`, out);
  return wrong.length;
}

/** Un verdict ne vaut que pour la version des puzzles qui a écrit le lot. */
function compared(file: string): boolean {
  const verdict = `${LOTS}/${file.replace('.txt', '.wasm')}`;
  const version = (path: string) => readFileSync(path, 'utf8').split(' ')[0];
  return existsSync(verdict) && version(verdict) === version(`${LOTS}/${file}`);
}

if (isMainThread && process.argv.includes('--lots')) {
  const only = option('scenario', '');
  const files = readdirSync(LOTS).filter(
    (f) => f.endsWith('.txt') && (!only || f.startsWith(`${only}-0`)) && !compared(f),
  );
  let [bad, done] = [0, 0];
  const run = () =>
    new Promise<void>((end, fail) => {
      const w = new Worker(new URL(import.meta.url), { workerData: {} });
      const next = () => {
        const file = files.shift();
        if (file) w.postMessage(file);
        else void w.terminate().then(() => end());
      };
      w.on('message', ([file, wrong]: [string, number]) => {
        bad += wrong;
        done++;
        console.log(`${file} : ${wrong ? `${wrong} graines DIFFÉRENTES` : 'identiques'}`);
        next();
      });
      w.on('error', fail);
      next();
    });
  await Promise.all(Array.from({ length: Number(option('fils', '3')) }, run));
  console.log(`${done} lots de ${LOT} graines comparés, ${bad} graines différentes`);
  process.exit(bad ? 1 : 0);
} else if (isMainThread) {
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
  const { scene, seeds } = workerData as { scene?: number; seeds: number };
  if (scene !== undefined) parentPort!.postMessage(await prints(scene, seeds));
  else {
    const m = await load();
    parentPort!.on('message', (file: string) => {
      parentPort!.postMessage([file, compareLot(m, file)]);
    });
  }
}
