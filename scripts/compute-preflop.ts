/**
 * Calcule deux jeux de données :
 *  - src/strategy/data/pushfold.json : équilibre du jeu « tapis ou fold » en tête-à-tête ;
 *  - src/strategy/data/strength.json : équité de chaque main de départ contre une main au hasard.
 *
 * Équités main contre main : échantillonnage à graine fixe, SAMPLES tirages par couple de mains.
 * Équilibre : jeu fictif, puis mesure de l'exploitabilité des stratégies arrondies telles que publiées.
 * Lancer : npx tsx scripts/compute-preflop.ts
 */
import { writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { computeEquity } from '../src/strategy/equity.ts';
import {
  cellCombos,
  emptyRange,
  expandRange,
  formatRange,
  parseRange,
  rangeShare,
  CELLS,
} from '../src/strategy/ranges.ts';

const SAMPLES = 40_000;
const THREADS = 4;
const STACKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 20];
const ITERATIONS = 20_000;

const only = (i: number) => {
  const r = emptyRange();
  r[i] = 1;
  return expandRange(r);
};

if (!isMainThread) {
  const { part } = workerData as { part: number };
  const combos = Array.from({ length: CELLS }, (_, i) => only(i));
  const out: [number, number, number][] = [];
  let k = 0;
  for (let i = 0; i < CELLS; i++)
    for (let j = i; j < CELLS; j++) {
      if (k++ % THREADS !== part) continue;
      const e =
        i === j
          ? 0.5
          : computeEquity({
              players: [combos[i], combos[j]],
              board: [],
              method: 'sampled',
              samples: SAMPLES,
              seed: `${i}-${j}`,
            }).equity[0];
      out.push([i, j, e]);
    }
  parentPort!.postMessage(out);
} else {
  void main();
}

async function main(): Promise<void> {
  const started = performance.now();
  const parts = await Promise.all(
    Array.from(
      { length: THREADS },
      (_, part) =>
        new Promise<[number, number, number][]>((resolve, reject) => {
          const w = new Worker(new URL(import.meta.url), {
            workerData: { part },
            execArgv: process.execArgv,
          });
          w.once('message', resolve);
          w.once('error', reject);
        }),
    ),
  );
  /** Équité de i contre j. */
  const eq = Array.from({ length: CELLS }, () => new Float64Array(CELLS));
  for (const [i, j, e] of parts.flat()) {
    eq[i][j] = e;
    eq[j][i] = 1 - e;
  }
  /** Nombre de couples de combinaisons sans carte commune. */
  const pairs = Array.from({ length: CELLS }, () => new Float64Array(CELLS));
  const all = Array.from({ length: CELLS }, (_, i) => only(i));
  for (let i = 0; i < CELLS; i++)
    for (let j = 0; j < CELLS; j++) {
      let n = 0;
      for (let x = 0; x < all[i].a.length; x++)
        for (let y = 0; y < all[j].a.length; y++) {
          const s = new Set([all[i].a[x], all[i].b[x], all[j].a[y], all[j].b[y]]);
          if (s.size === 4) n++;
        }
      pairs[i][j] = n;
    }
  const totalPairs = 1326 * 1225;

  const strength = Array.from({ length: CELLS }, (_, i) => {
    let e = 0;
    let n = 0;
    for (let j = 0; j < CELLS; j++) {
      e += pairs[i][j] * eq[i][j];
      n += pairs[i][j];
    }
    return Number((e / n).toFixed(4));
  });
  writeFileSync('src/strategy/data/strength.json', JSON.stringify(strength) + '\n');

  /** Gain moyen (bb, par rapport au début de la main) de chaque main, en poussant puis en suivant. */
  const pushValue = (call: number[], stack: number) =>
    Array.from({ length: CELLS }, (_, i) => {
      let v = 0;
      let n = 0;
      for (let j = 0; j < CELLS; j++) {
        const w = pairs[i][j];
        n += w;
        v += w * (call[j] * (2 * stack * eq[i][j] - stack) + (1 - call[j]) * 1);
      }
      return v / n;
    });
  const callDelta = (push: number[], stack: number) =>
    // Différence (non normalisée) entre suivre et se coucher (-1 bb), face à la range poussée.
    Array.from({ length: CELLS }, (_, j) => {
      let v = 0;
      for (let i = 0; i < CELLS; i++)
        v += pairs[j][i] * push[i] * (2 * stack * eq[j][i] - stack + 1);
      return v / totalPairs;
    });
  /** Valeur du jeu pour la petite blinde. */
  const gameValue = (push: number[], call: number[], stack: number) => {
    const pv = pushValue(call, stack);
    let v = 0;
    for (let i = 0; i < CELLS; i++)
      v += (cellCombos(i) / 1326) * (push[i] * pv[i] + (1 - push[i]) * -0.5);
    return v;
  };
  const exploitability = (push: number[], call: number[], stack: number) => {
    const bestPush = pushValue(call, stack).map((v) => (v > -0.5 ? 1 : 0));
    const bestCall = callDelta(push, stack).map((v) => (v > 0 ? 1 : 0));
    return gameValue(bestPush, call, stack) - gameValue(push, bestCall, stack);
  };

  const solutions = STACKS.map((stack) => {
    let push = new Array<number>(CELLS).fill(1);
    let call = new Array<number>(CELLS).fill(1);
    for (let t = 1; t <= ITERATIONS; t++) {
      const bp = pushValue(call, stack);
      const step = 1 / (t + 1);
      push = push.map((p, i) => p + step * ((bp[i] > -0.5 ? 1 : 0) - p));
      const bc = callDelta(push, stack);
      call = call.map((c, i) => c + step * ((bc[i] > 0 ? 1 : 0) - c));
    }
    // Arrondi au centième, fréquences presque pures ramenées à 0 ou 1.
    const round = (r: number[]) =>
      r.map((x) => (x < 0.02 ? 0 : x > 0.98 ? 1 : Number(x.toFixed(2))));
    const publishedPush = parseRange(formatRange(round(push)));
    const publishedCall = parseRange(formatRange(round(call)));
    const result = {
      stack,
      push: formatRange(publishedPush),
      call: formatRange(publishedCall),
      value: Number(gameValue(publishedPush, publishedCall, stack).toFixed(4)),
      exploitability: Number(exploitability(publishedPush, publishedCall, stack).toFixed(5)),
    };
    console.log(
      `${stack} bb : pousse ${(100 * rangeShare(publishedPush)).toFixed(1)} %, suit ${(100 * rangeShare(publishedCall)).toFixed(1)} %, valeur ${result.value}, exploitabilité ${result.exploitability}`,
    );
    return result;
  });
  writeFileSync(
    'src/strategy/data/pushfold.json',
    JSON.stringify(
      {
        version: 1,
        game: 'Tête-à-tête, blindes 0,5/1 bb, sans ante. La petite blinde met à tapis ou se couche, la grosse blinde suit ou se couche.',
        method: `Jeu fictif, ${ITERATIONS} itérations. Équités échantillonnées, ${SAMPLES} tirages par couple de mains, graine fixe.`,
        solutions,
      },
      null,
      1,
    ) + '\n',
  );
  console.log(`Terminé en ${((performance.now() - started) / 1000).toFixed(0)} s`);
}
