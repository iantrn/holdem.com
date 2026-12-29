import {
  decodeRanges,
  type RangeIndex,
  type RangeNode,
  type RangePart,
  type RangeTable,
} from '../strategy/range-library.ts';
import { tableFiles } from '../workers/table-files.ts';

/** Morceaux gardés en mémoire : une ligne en lit deux, le reste sert aux retours en arrière. */
const KEPT = 8;

const read = tableFiles(document.baseURI, 'tables/ranges');
let index: Promise<RangeIndex> | undefined;
const parts = new Map<string, Promise<RangePart>>();

/** Oublie une promesse échouée : l'essai suivant relit le fichier. */
export function rangeIndex(): Promise<RangeIndex> {
  index ??= read('index.json').then(
    (bytes) => JSON.parse(new TextDecoder().decode(bytes)) as RangeIndex,
  );
  index.catch(() => (index = undefined));
  return index;
}

export async function rangeNode(table: RangeTable, id: number): Promise<RangeNode> {
  // Un morceau vide commence au même nœud que le suivant : le dernier qui commence avant contient le nœud.
  const rank = table.starts.findLastIndex((from) => from <= id);
  const name = `${table.id}-${rank}.tab`;
  const part = parts.get(name) ?? read(name).then(decodeRanges);
  parts.delete(name);
  parts.set(name, part);
  part.catch(() => parts.delete(name));
  if (parts.size > KEPT) parts.delete(parts.keys().next().value!);
  return (await part).node(id - table.starts[rank]);
}
