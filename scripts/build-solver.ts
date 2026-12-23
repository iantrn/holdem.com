/**
 * Compile le solveur Rust en WebAssembly : `npm run solver:build`. Demande Rust et sa cible
 * wasm32-unknown-unknown. Le module est versionné : utiliser l'application ne demande pas Rust.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { sourceHash } from './solver-hash.ts';

execFileSync('cargo', ['build', '--release', '--lib', '--target', 'wasm32-unknown-unknown'], {
  cwd: 'solver',
  stdio: 'inherit',
});
const bytes = readFileSync('solver/target/wasm32-unknown-unknown/release/solver.wasm');
writeFileSync('src/workers/solver.wasm', bytes);
writeFileSync('solver/wasm.sha256', sourceHash() + '\n');
console.log(`src/workers/solver.wasm : ${(bytes.length / 1000).toFixed(0)} Ko`);
