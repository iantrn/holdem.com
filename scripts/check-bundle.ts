/** Contrôle le poids de la version construite par rapport aux budgets d'ARCHITECTURE.md. */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_INITIAL_JS = 130_000;
const BUDGET_TOTAL = 320_000;
const BUDGET_SOLVER = 80_000;

const size = (file: string) => gzipSync(readFileSync(join('dist', file))).length;
const html = readFileSync('dist/index.html', 'utf8');
const initial = [...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
const assets = readdirSync('dist/assets').filter((f) => /\.(js|css)$/.test(f));

const initialSize = initial.reduce((s, f) => s + size(f), 0);
const total = assets.reduce((s, f) => s + size('assets/' + f), 0);
const solver = readdirSync('dist/assets')
  .filter((f) => f.endsWith('.wasm'))
  .reduce((s, f) => s + size('assets/' + f), 0);
const ko = (n: number) => `${(n / 1000).toFixed(1)} Ko`;

console.log(`JavaScript initial (gzip) : ${ko(initialSize)} / ${ko(BUDGET_INITIAL_JS)}`);
console.log(`JavaScript et CSS, total (gzip) : ${ko(total)} / ${ko(BUDGET_TOTAL)}`);
console.log(`Module du solveur (gzip) : ${ko(solver)} / ${ko(BUDGET_SOLVER)}`);
if (
  !solver ||
  solver > BUDGET_SOLVER ||
  !initial.length ||
  initialSize > BUDGET_INITIAL_JS ||
  total > BUDGET_TOTAL
) {
  console.error('Budget dépassé');
  process.exit(1);
}
