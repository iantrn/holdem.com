/**
 * Compresse les tables calculées par `solver/` et écrit leur liste : `npm run tables:pack`.
 * Lit `solver/target/resolutions/`, écrit `public/tables/`. Les fichiers gardent l'extension `.tab` : un
 * serveur ne les décompresse donc pas de lui-même.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { flopKey, type FlopSpot } from '../src/strategy/flop-table.ts';
import type { Format } from '../src/strategy/situation.ts';
import type { TableIndex } from '../src/workers/study.ts';

const FROM = 'solver/target/resolutions';
const TO = 'public/tables';
/** GitHub refuse un fichier plus lourd. Le poids de l'ensemble se contrôle au build : scripts/check-bundle.ts. */
const LIMIT = 100_000_000;

mkdirSync(TO, { recursive: true });
const headerOf = (bytes: Buffer): unknown =>
  JSON.parse(bytes.subarray(8, 8 + bytes.readUInt32LE(4)).toString());
const index: TableIndex = { version: '', preflop: [], flops: [] };
const hash = createHash('sha256');
let total = 0;
const pack = (name: string, bytes: Buffer): number => {
  const small = gzipSync(bytes, { level: 9 });
  if (small.length > LIMIT) throw new Error(`${name} dépasse la limite d'un fichier sur GitHub.`);
  writeFileSync(join(TO, name), small);
  hash.update(small);
  total += small.length;
  return small.length;
};
const byNumber = (a: string, b: string) => a.localeCompare(b, 'fr', { numeric: true });
const gaps = new Map<string, number[]>();
const names = readdirSync(FROM)
  .filter((f) => f.endsWith('.tab'))
  .sort(byNumber);
/** Une situation de flop compte 65 fichiers de 27 flops. En cours de calcul, elle attend la fin. */
const PACKS = 65;
const spotOf = (name: string) => name.replace(/-\d+\.tab$/, '');
const counts = new Map<string, number>();
for (const name of names) counts.set(spotOf(name), (counts.get(spotOf(name)) ?? 0) + 1);
for (const name of names) {
  if (name.startsWith('flop-') && counts.get(spotOf(name)) !== PACKS) continue;
  const bytes = readFileSync(join(FROM, name));
  // Un en-tête sans rien derrière : calcul à refaire, que `tables flop` reprendra.
  if (bytes.length <= 8 + bytes.readUInt32LE(4)) continue;
  const size = pack(name, bytes);
  if (name.startsWith('preflop-')) {
    const h = headerOf(bytes) as { id: string; players: number; stack: number };
    const format = h.id.split('-')[0] as Format;
    const { id, players, stack } = h;
    index.preflop.push({ id, kind: 'preflop', format, players, stack, bytes: size });
    continue;
  }
  const h = headerOf(bytes) as Omit<FlopSpot, 'packs'> & { flops: number[][] };
  let spot = index.flops.find((s) => s.id === h.id);
  if (!spot) {
    const { id, pot, stack, leader, ranges, sample, iterations } = h;
    spot = { id, pot, stack, leader, ranges, sample, iterations, gap: 0, packs: [] };
    index.flops.push(spot);
    gaps.set(id, []);
  }
  spot.packs.push({ file: name, keys: h.flops.map(flopKey).join(' '), bytes: size });
  gaps.get(h.id)!.push(h.gap);
}
for (const s of index.flops) {
  const list = gaps.get(s.id)!;
  s.gap = Number((list.reduce((a, b) => a + b, 0) / list.length).toFixed(5));
}
index.version = hash.copy().digest('hex').slice(0, 12);
pack('index.json', Buffer.from(JSON.stringify(index)));

const mo = (n: number) => `${(n / 1e6).toFixed(1).replace('.', ',')} Mo`;
for (const f of index.preflop) console.log(`préflop ${f.id} : ${mo(f.bytes)}`);
for (const s of index.flops) {
  const flops = s.packs.reduce((n, p) => n + p.keys.split(' ').length, 0);
  const size = s.packs.reduce((n, p) => n + p.bytes, 0);
  console.log(`flop ${s.id} : ${flops} flops sur 1755, ${s.packs.length} fichiers, ${mo(size)}`);
}
console.log(`Total : ${mo(total)}`);
