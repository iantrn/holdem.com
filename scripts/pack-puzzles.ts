/**
 * Compresse les tables réunies par `puzzles assembler` et écrit leur liste : `npm run puzzles:pack`.
 * Lit `solver/target/puzzles/pret/`, écrit `public/tables/puzzles/`.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { FLOP_LINES } from '../src/strategy/puzzle.ts';

const FROM = 'solver/target/puzzles/pret';
const TO = 'public/tables/puzzles';
const FILES = ['preflop.bin', ...FLOP_LINES.map((id) => `${id}.flops`)];

mkdirSync(TO, { recursive: true });
const hash = createHash('sha256');
let total = 0;
const files = FILES.map((name) => {
  const raw = readFileSync(join(FROM, name));
  const small = gzipSync(raw, { level: 9 });
  hash.update(raw);
  // L'extension `.tab` : un serveur ne décompresse pas ces fichiers de lui-même.
  writeFileSync(join(TO, `${name}.tab`), small);
  total += small.length;
  console.log(
    `${name} : ${(small.length / 1000).toFixed(0)} Ko, ${(raw.length / 1000).toFixed(0)} une fois lu`,
  );
  return { name: `${name}.tab`, bytes: small.length };
});
const known = [...files.map((f) => f.name), 'index.json'];
for (const old of readdirSync(TO).filter((f) => !known.includes(f))) rmSync(join(TO, old));
const index = { version: hash.digest('hex').slice(0, 8), files };
writeFileSync(join(TO, 'index.json'), gzipSync(JSON.stringify(index), { level: 9 }));
console.log(`Total : ${(total / 1e6).toFixed(2)} Mo, version ${index.version}`);
