import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

/** Empreinte des sources du module : `solver/wasm.sha256` dit de quelle version il a été compilé. */
export function sourceHash(): string {
  const hash = createHash('sha256');
  const sources = readdirSync('solver/src')
    .filter((f) => f.endsWith('.rs') && f !== 'main.rs' && f !== 'native.rs' && f !== 'range.rs')
    .sort()
    .map((f) => `solver/src/${f}`);
  for (const f of [...sources, 'solver/Cargo.toml', 'solver/.cargo/config.toml'])
    hash.update(readFileSync(f, 'utf8').replaceAll('\r\n', '\n'));
  return hash.digest('hex');
}
