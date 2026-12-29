/** Contrôle le poids de la version construite par rapport aux budgets d'ARCHITECTURE.md. */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_INITIAL_JS = 130_000;
const BUDGET_TOTAL = 400_000;
const BUDGET_SOLVER = 80_000;
/** Module des puzzles, chargé à l'ouverture de leur écran : solveur, préflop et tables de flop. */
const BUDGET_PUZZLES = 110_000;
/** Tout le site : limite de GitHub Pages. Les tables du solveur, chargées à la demande, en font presque tout. */
const LIMIT_SITE = 1_000_000_000;
/** Un seul fichier : limite de GitHub. */
const LIMIT_FILE = 100_000_000;
/** Ce qu'une première visite télécharge : tout le site, sans les tables. */
const BUDGET_FIRST = 10_000_000;

const size = (file: string) => gzipSync(readFileSync(join('dist', file))).length;
const html = readFileSync('dist/index.html', 'utf8');
const initial = [...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
const assets = readdirSync('dist/assets').filter((f) => /\.(js|css)$/.test(f));

const initialSize = initial.reduce((s, f) => s + size(f), 0);
const total = assets.reduce((s, f) => s + size('assets/' + f), 0);
const modules = readdirSync('dist/assets').filter((f) => f.endsWith('.wasm'));
const weight = (files: string[]) => files.reduce((s, f) => s + size('assets/' + f), 0);
const puzzles = weight(modules.filter((f) => f.startsWith('puzzle')));
// Tout module qui n'est pas celui des puzzles compte pour le solveur.
const solver = weight(modules.filter((f) => !f.startsWith('puzzle')));
const sizes = (dir: string): number[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sizes(join(dir, e.name)) : [statSync(join(dir, e.name)).size],
  );
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const files = sizes('dist');
const site = sum(files);
const heaviest = files.reduce((a, b) => Math.max(a, b), 0);
const tables = sum(sizes('dist/tables'));
const first = site - tables;
const mo = (n: number) => `${(n / 1e6).toFixed(1)} Mo`;
const ko = (n: number) => `${(n / 1000).toFixed(1)} Ko`;

console.log(`JavaScript initial (gzip) : ${ko(initialSize)} / ${ko(BUDGET_INITIAL_JS)}`);
console.log(`JavaScript et CSS, total (gzip) : ${ko(total)} / ${ko(BUDGET_TOTAL)}`);
console.log(`Module du solveur (gzip) : ${ko(solver)} / ${ko(BUDGET_SOLVER)}`);
console.log(`Module des puzzles (gzip) : ${ko(puzzles)} / ${ko(BUDGET_PUZZLES)}`);
console.log(`Tables à la demande : ${mo(tables)}`);
console.log(`Site publié : ${mo(site)} / ${mo(LIMIT_SITE)}`);
console.log(`Plus gros fichier : ${mo(heaviest)} / ${mo(LIMIT_FILE)}`);
console.log(`Première visite, tout le site sans les tables : ${mo(first)} / ${mo(BUDGET_FIRST)}`);
if (
  !solver ||
  !puzzles ||
  !tables ||
  site > LIMIT_SITE ||
  heaviest > LIMIT_FILE ||
  first > BUDGET_FIRST ||
  solver > BUDGET_SOLVER ||
  puzzles > BUDGET_PUZZLES ||
  !initial.length ||
  initialSize > BUDGET_INITIAL_JS ||
  total > BUDGET_TOTAL
) {
  console.error('Budget dépassé');
  process.exit(1);
}
