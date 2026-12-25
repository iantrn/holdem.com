/**
 * Compile les deux modules WebAssembly : `npm run solver:build`. Demande Rust et sa cible
 * wasm32-unknown-unknown. Ils sont versionnés : utiliser l'application ne demande pas Rust.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { sourceHash } from './solver-hash.ts';

const TARGET = 'wasm32-unknown-unknown';
/** Un module par usage : ouvrir les puzzles ne télécharge pas le solveur de table, et l'inverse. */
const MODULES = { table: 'solver', puzzle: 'puzzle' };

for (const [feature, name] of Object.entries(MODULES)) {
  const out = `target/modules/${feature}`;
  const args = ['--release', '--lib', '--target', TARGET, '--target-dir', out];
  execFileSync('cargo', ['build', ...args, '--no-default-features', '--features', feature], {
    cwd: 'solver',
    stdio: 'inherit',
  });
  const bytes = readFileSync(`solver/${out}/${TARGET}/release/solver.wasm`);
  writeFileSync(`src/workers/${name}.wasm`, bytes);
  console.log(`src/workers/${name}.wasm : ${(bytes.length / 1000).toFixed(0)} Ko`);
}
writeFileSync('solver/wasm.sha256', sourceHash() + '\n');
