import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

/** Absents du module : ligne de commande, et calcul du préflop fait une fois pour toutes. */
const NATIVE = [
  'ring',
  'realization',
  'main',
  'native',
  'range',
  'audit',
  'deal',
  'train',
  'whole',
];

/** Empreinte des sources du module : `solver/wasm.sha256` dit de quelle version il a été compilé. */
export function sourceHash(): string {
  const hash = createHash('sha256');
  const sources = readdirSync('solver/src')
    .filter((f) => f.endsWith('.rs') && !NATIVE.includes(f.slice(0, -3)))
    .sort()
    .map((f) => `solver/src/${f}`);
  for (const f of [...sources, 'solver/Cargo.toml', 'solver/.cargo/config.toml'])
    hash.update(readFileSync(f, 'utf8').replaceAll('\r\n', '\n'));
  return hash.digest('hex');
}
