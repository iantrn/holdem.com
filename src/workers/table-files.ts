import type { TableIndex } from './study.ts';

/** Cache des tables, à part de celui de l'application : une mise à jour de l'écran ne les efface pas. */
const CACHE = 'holdem-tables-';
/** Copie de secours de la liste. Une autre adresse que la vraie : le service worker ne la sert pas à sa place. */
const SPARE = '?hors-ligne';

export class Missing extends Error {}

async function unzip(answer: Response): Promise<Uint8Array> {
  const stream = answer.body!.pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function get(url: string, options?: RequestInit): Promise<Response> {
  const answer = await fetch(url, options).catch(() => null);
  if (!answer?.ok)
    throw new Missing('Table non téléchargée. Ouvrez cette situation une fois en ligne.');
  return answer;
}

/** Lit les tables de `base`, et garde celles qui ont servi pour le hors-ligne. */
export function tableFiles(base: string): (name: string) => Promise<Uint8Array> {
  const urlOf = (name: string) => new URL(`tables/${name}`, base).href;
  // Absent d'une page ouverte sans connexion sûre : les tables se lisent, sans être gardées.
  const store = typeof caches === 'undefined' ? null : caches;
  let cache: Promise<Cache> | null = null;

  const readIndex = async (): Promise<Uint8Array> => {
    const url = urlOf('index.json');
    let answer: Response;
    try {
      answer = await get(url, { cache: 'no-cache' });
    } catch (e) {
      const spare = await store?.match(url + SPARE);
      if (!spare) throw e;
      answer = spare;
    }
    const copy = answer.clone();
    const bytes = await unzip(answer);
    if (store) {
      const { version } = JSON.parse(new TextDecoder().decode(bytes)) as TableIndex;
      const name = CACHE + version;
      cache = store.open(name);
      // Un stockage plein n'empêche pas de répondre.
      await (await cache).put(url + SPARE, copy).catch(() => undefined);
      const old = (await store.keys()).filter((k) => k.startsWith(CACHE) && k !== name);
      await Promise.all(old.map((k) => store.delete(k)));
    }
    return bytes;
  };

  return async (name) => {
    if (name === 'index.json') return readIndex();
    const url = urlOf(name);
    const kept = await (await cache)?.match(url);
    if (kept) return unzip(kept);
    const answer = await get(url);
    const copy = answer.clone();
    const bytes = await unzip(answer);
    void (await cache)?.put(url, copy).catch(() => undefined);
    return bytes;
  };
}
