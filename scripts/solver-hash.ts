import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

/** Absents des modules : ligne de commande, et calculs faits une fois pour toutes. */
const NATIVE = [
  'audit',
  'flops',
  'formats',
  'joint',
  'main',
  'native',
  'puzzle/check',
  'puzzle/lines',
  'realization',
  'ring',
  'three_way',
  'train',
  'whole',
  'worth',
];

/** Empreinte des sources des deux modules : `solver/wasm.sha256` dit de quelle version ils viennent. */
export function sourceHash(): string {
  const hash = createHash('sha256');
  const sources = ['', 'puzzle/']
    .flatMap((dir) =>
      readdirSync(`solver/src/${dir}`)
        .filter((f) => f.endsWith('.rs') && !NATIVE.includes(dir + f.slice(0, -3)))
        .map((f) => `solver/src/${dir}${f}`),
    )
    .sort();
  for (const f of [...sources, 'solver/Cargo.toml', 'solver/.cargo/config.toml'])
    hash.update(readFileSync(f, 'utf8').replaceAll('\r\n', '\n'));
  return hash.digest('hex');
}
