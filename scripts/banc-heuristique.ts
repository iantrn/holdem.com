/**
 * Banc d'essai des règles postflop : compare le conseil de l'application (`advise`) aux notes du solveur
 * sur des puzzles à deux joueurs, tirés à neuf.
 *
 *   npx tsx scripts/banc-heuristique.ts --graines=7000-7120
 *   npx tsx scripts/banc-heuristique.ts --graines=7000-7120 --garder=/tmp/etude.json
 *   npx tsx scripts/banc-heuristique.ts --lire=/tmp/etude.json
 *
 * « --garder » écrit les puzzles tirés, le plus long ; « --lire » les relit après un changement de règle.
 * Étudier une règle et la confirmer se font sur deux plages de graines différentes.
 *
 * - Contraire : tout ce que le conseil recommande est une erreur pour le solveur, à toutes les tailles.
 * - Injuste : la meilleure action du solveur est jugée « erreur » par le conseil.
 * - Perte : ce que coûte la recommandation, en part du pot, à la taille proposée la plus proche.
 *
 * Biais connu : la bonne action d'un puzzle est tirée à chances égales, puis une main où elle est la bonne.
 * Une réponse rare compte donc trop. Une règle qui gagne ici se confirme sur des ranges entières, avec
 * `banc-flops.ts` au flop : deux règles sur cinq n'ont pas passé cette seconde épreuve le 27 décembre 2026.
 *
 * Limites : un puzzle ne pose qu'une décision nette, entre ranges d'équilibre. Un coup contre un bot qui
 * paie trop n'y ressemble pas, et rien n'est mesuré à trois joueurs.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';
import type { Hole } from '../src/domain/hand.ts';
import { advise } from '../src/strategy/advice.ts';
import { AFTER_TABLES, readPuzzle, SCENES } from '../src/strategy/puzzle.ts';
import { judge } from '../src/strategy/review.ts';
import { wilson } from '../src/training/stats.ts';
import { loadPuzzles } from '../src/workers/puzzle-module.ts';

const SAMPLES = 4000;
const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const args = new Map(
  process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=') as [string, string]),
);

/** Scénario, graine et puzzle, tel que le module le rend. */
type Drawn = [scene: string, seed: number, text: string];
interface Row {
  scene: string;
  street: string;
  against: boolean;
  unfair: boolean;
  loss: number;
  kind: string;
}

async function draw(first: number, last: number, part: number, parts: number): Promise<Drawn[]> {
  const module = await loadPuzzles(readFileSync(at('src/workers/puzzle.wasm')));
  const table = (x: string) => gunzipSync(readFileSync(at(`public/tables/puzzles/${x}.tab`)));
  module.preflop(table('preflop.bin'));
  AFTER_TABLES.forEach((x, i) => module.flops(i, table(x)));
  const drawn: Drawn[] = [];
  // Le décalage par graine donne à chaque processus de tous les scénarios : certains sont bien plus lents.
  let turn = 0;
  for (let seed = first; seed < last; seed++)
    SCENES.forEach((s, i) => {
      if (s.side !== 'postflop' || s.id === 'trois' || (seed + turn++) % parts !== part) return;
      const text = module.open(i, seed);
      // Un nombre dit pourquoi ce tirage ne fait pas une question nette.
      if (typeof text === 'string') drawn.push([s.id, seed, text]);
    });
  return drawn;
}

function compare([scene, seed, text]: Drawn): Row | null {
  const p = readPuzzle(text);
  if (!p.ask) return null;
  const last = p.states.at(-1)!;
  const holes = last.config.holes.map((_, i): Hole | null => (i === p.hero ? p.hole : null));
  const state = { ...last, config: { ...last.config, holes } };
  const advice = advise(state, { seed: `banc ${seed}`, samples: SAMPLES });
  const { options } = p.ask;
  const best = options[p.ask.best];
  const action =
    best.type === 'bet' || best.type === 'raise'
      ? { type: best.type, to: best.to }
      : { type: best.type };
  const picks = advice.lines
    .filter((l) => l.verdict === 'best')
    .map((l) => options.filter((o) => o.type === l.type && o.verdict))
    .map((same, i) => ({ same, line: advice.lines.filter((l) => l.verdict === 'best')[i] }))
    .filter((x) => x.same.length > 0);
  const near = picks.map(({ same, line }) =>
    same.reduce((a, b) =>
      Math.abs(a.to - (line.to ?? 0)) <= Math.abs(b.to - (line.to ?? 0)) ? a : b,
    ),
  );
  const against =
    picks.length > 0 && picks.every(({ same }) => same.every((o) => o.verdict === 'mistake'));
  return {
    scene,
    street: last.street,
    against,
    unfair: judge(state, action, advice)?.verdict === 'mistake',
    loss: near.length ? near.reduce((sum, o) => sum + o.loss, 0) / near.length : 0,
    kind: `${last.street} : ${picks.map((x) => x.line.type).join('/')} au lieu de ${best.type}`,
  };
}

const share = (n: number, count: number) => {
  const { low, high } = wilson(n, count);
  const pc = (x: number) => (100 * x).toFixed(1).replace('.', ',');
  return `${pc(n / count)} % (${pc(low)} à ${pc(high)})`;
};

function report(rows: readonly Row[]) {
  const line = (name: string, list: readonly Row[]) => {
    const losses = list.map((r) => r.loss);
    const mean = losses.reduce((a, b) => a + b, 0) / list.length;
    const spread = Math.sqrt(
      losses.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, list.length - 1) / list.length,
    );
    console.log(
      `| ${name} | ${list.length} | ${share(list.filter((r) => r.against).length, list.length)} | ` +
        `${share(list.filter((r) => r.unfair).length, list.length)} | ` +
        `${(100 * mean).toFixed(1).replace('.', ',')} ± ${(196 * spread).toFixed(1).replace('.', ',')} |`,
    );
  };
  console.log('| Décisions | Nombre | Contraires | Injustes | Perte moyenne, en % du pot |');
  console.log('| --- | --- | --- | --- | --- |');
  line('Toutes', rows);
  for (const by of ['street', 'scene'] as const)
    for (const key of new Set(rows.map((r) => r[by])))
      line(
        key,
        rows.filter((r) => r[by] === key),
      );
  const kinds = new Map<string, number>();
  for (const r of rows) if (r.against) kinds.set(r.kind, (kinds.get(r.kind) ?? 0) + 1);
  console.log('\nConseils contraires, du plus fréquent au plus rare :');
  for (const [kind, n] of [...kinds].sort((a, b) => b[1] - a[1])) console.log(`- ${n} × ${kind}`);
}

const file = args.get('lire');
const [first, last] = (args.get('graines') ?? '7000-7120').split('-').map(Number);
const part = args.get('part')?.split('/').map(Number);
if (part)
  writeFileSync(args.get('garder')!, JSON.stringify(await draw(first, last, part[0], part[1])));
else {
  let drawn: Drawn[];
  if (file) drawn = JSON.parse(readFileSync(file, 'utf8')) as Drawn[];
  else {
    const folder = mkdtempSync(join(tmpdir(), 'banc-'));
    const parts = availableParallelism();
    try {
      const pieces = await Promise.all(
        Array.from({ length: parts }, async (_, i) => {
          const piece = join(folder, `${i}.json`);
          await promisify(execFile)('npx', [
            ...['tsx', fileURLToPath(import.meta.url), `--graines=${first}-${last}`],
            ...[`--part=${i}/${parts}`, `--garder=${piece}`],
          ]);
          return JSON.parse(readFileSync(piece, 'utf8')) as Drawn[];
        }),
      );
      drawn = pieces.flat();
    } finally {
      rmSync(folder, { recursive: true });
    }
    if (args.has('garder')) writeFileSync(args.get('garder')!, JSON.stringify(drawn));
  }
  report(drawn.flatMap((x) => compare(x) ?? []));
}
