/**
 * Compresse la bibliothèque de ranges calculée par `ranges calculer` et écrit sa liste : `npm run ranges:pack`.
 * Lit `solver/target/bibliotheque/`, écrit `public/tables/ranges/`. Une table absente du premier dossier
 * garde ses fichiers déjà publiés : un calcul repris sur une autre machine complète la bibliothèque.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  decodeRanges,
  tableDoubts,
  type RangeIndex,
  type RangeTable,
} from '../src/strategy/range-library.ts';

const FROM = 'solver/target/bibliotheque';
const TO = 'public/tables/ranges';
mkdirSync(TO, { recursive: true });

const old = join(TO, 'index.json');
const tables = new Map<string, RangeTable>();
if (existsSync(old)) {
  const index = JSON.parse(gunzipSync(readFileSync(old)).toString()) as RangeIndex;
  index.tables.forEach((x) => tables.set(x.id, x));
}
const fresh = existsSync(FROM) ? readdirSync(FROM).filter((f) => f.endsWith('.json')) : [];
for (const name of fresh) {
  const head = JSON.parse(readFileSync(join(FROM, name), 'utf8')) as RangeTable;
  let nodes = 0;
  const bytes = head.starts.map((from, k) => {
    const file = `${head.id}-${k}.tab`;
    const raw = readFileSync(join(FROM, file));
    if (from !== nodes) throw new Error(`${file} : premier nœud ${nodes}, attendu ${from}`);
    nodes += decodeRanges(raw).count;
    const small = gzipSync(raw, { level: 9 });
    writeFileSync(join(TO, file), small);
    return small.length;
  });
  if (nodes !== head.nodes) throw new Error(`${head.id} : ${nodes} nœuds, attendu ${head.nodes}`);
  tables.set(head.id, { ...head, bytes });
}
const list = [...tables.values()].sort((a, b) => a.id.localeCompare(b.id, 'fr', { numeric: true }));
const hash = createHash('sha256');
for (const x of list)
  for (const k of x.starts.keys()) hash.update(readFileSync(join(TO, `${x.id}-${k}.tab`)));
const index: RangeIndex = { version: hash.digest('hex').slice(0, 12), tables: list };
writeFileSync(old, gzipSync(JSON.stringify(index), { level: 9 }));

const total = (x: RangeTable) => x.bytes.reduce((a, b) => a + b, 0);
for (const x of list)
  console.log(
    `${x.id} : ${x.nodes} décisions, ${(total(x) / 1e6).toFixed(2)} Mo, écart ${x.gap}, stabilité ${x.drift}`,
    tableDoubts(x).join(' '),
  );
console.log(
  `${list.length} tables, ${(list.reduce((s, x) => s + total(x), 0) / 1e6).toFixed(1)} Mo`,
);
