/**
 * Mesures du solveur de table dans un navigateur, sur le site construit : `npm run bench:table`.
 *   --navigateur firefox   chromium par défaut ; FIREFOX ou WEBKIT donne un exécutable à part
 *   --bride                processeur ralenti quatre fois, Chromium seulement
 *   --seul                 un seul worker de calcul, comme sur un appareil à un cœur
 *   --fois 40              questions par type de spot
 * Chaque question est nouvelle : aucune réponse ne sort d'un calcul déjà fait.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Worker } from 'node:worker_threads';
import * as playwright from '@playwright/test';
import { preview } from 'vite';
import { cardToString } from '../src/domain/cards.ts';
import { rngFrom } from '../src/domain/rng.ts';

const option = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : (process.argv[i + 1] ?? '');
};
const flag = (name: string) => process.argv.includes(`--${name}`);
const name = (option('navigateur') ?? 'chromium') as 'chromium' | 'firefox' | 'webkit';
const count = Number(option('fois') ?? 40);
const slow = flag('bride');

const BTN = 'f+f+f+f+f+f+250+f+c';
/** Nom, début de la ligne, cartes du tableau. `{n}` change à chaque question. */
const SPOTS: [string, string, number][] = [
  ['Préflop à neuf', '', 0],
  ['Flop à deux, table', `joueurs=9&ligne=${BTN}`, 3],
  ['Flop à deux, sans table', 'joueurs=9&ligne=f+f+250+f+f+f+f+f+c', 3],
  ['Turn à deux', `joueurs=9&ligne=${BTN}+x+180+c`, 4],
  ['Rivière à deux', `joueurs=9&ligne=${BTN}+x+180+c+x+x`, 5],
  ['Flop à trois', 'joueurs=9&ligne=f+f+f+f+f+f+250+c+c', 3],
  ['Turn à trois', 'joueurs=9&ligne=f+f+f+f+f+f+250+c+c+x+x+x', 4],
  ['Flop à quatre', 'joueurs=9&ligne=f+f+f+f+f+250+c+c+c', 3],
];
const PREFLOP = ['', 'f', 'f+f', 'f+f+f', 'f+f+f+f', 'f+f+f+f+f', 'f+f+f+f+f+f', 'f+f+f+f+f+f+f'];

const rng = rngFrom('mesure-table');
function board(n: number): string {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  return Array.from({ length: n }, () =>
    cardToString(deck.splice(Math.floor(rng.next() * deck.length), 1)[0]),
  ).join('+');
}
function question(line: string, cards: number, i: number): string {
  if (cards) return `${line}&tableau=${board(cards)}`;
  // Une ouverture à chaque place, puis la réponse des suivants : 16 questions, qui reviennent.
  const folds = PREFLOP[i % 8];
  const open = i % 16 < 8 ? '' : `${folds ? '+' : ''}250`;
  return `joueurs=9&ligne=${folds}${open}`;
}

const sorted = (x: number[]) => [...x].sort((a, b) => a - b);
const at = (x: number[], q: number) =>
  sorted(x)[Math.min(x.length - 1, Math.max(0, Math.ceil(q * x.length) - 1))];
const fr = (x: number, digits = 0) => x.toFixed(digits).replace('.', ',');

interface Shot {
  total: number;
  text: string;
  frame: number;
}
/** Du changement d'adresse à la première image qui montre la réponse, avec la plus longue image d'ici là. */
const ask = (page: playwright.Page, query: string) =>
  page.evaluate<Shot>(`new Promise((resolve, reject) => {
    location.hash = '#/etudier';
    const begin = () => {
      if (document.querySelector('.table-fiabilite')) return requestAnimationFrame(begin);
      const start = performance.now();
      let last = start, frame = 0;
      location.hash = ${JSON.stringify(`#/etudier/table?${query}`)};
      const look = () => {
        const now = performance.now();
        frame = Math.max(frame, now - last);
        last = now;
        const found = document.querySelector('.table-fiabilite');
        if (found) resolve({ total: now - start, text: found.textContent, frame });
        else if (now - start > 60000) reject(new Error('Sans réponse : ${query}'));
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    };
    requestAnimationFrame(begin);
  })`);

/** Processus de rendu lancés par ce script. Linux seulement. */
function renderers(): number[] {
  const parents = new Map<number, number>();
  for (const pid of readdirSync('/proc').filter((p) => /^\d+$/.test(p)))
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      parents.set(Number(pid), Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]));
    } catch {
      // Un processus qui vient de finir.
    }
  const mine = (pid: number): boolean =>
    pid === process.pid || (parents.has(pid) && mine(parents.get(pid)!));
  return [...parents.keys()].filter(
    (pid) => mine(pid) && readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('--type=renderer'),
  );
}
/** Mémoire propre de ces processus, en Mo. */
const memory = () =>
  renderers().reduce(
    (sum, pid) =>
      sum +
      Number(
        /^Private_Dirty:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))![1],
      ) /
        1024,
    0,
  );

/**
 * Laisse aux processus de rendu un quart du temps : 4 ms de marche, 12 ms d'arrêt. Le réglage de Chromium
 * (`Emulation.setCPUThrottlingRate`) ne ralentit que le fil de la page, jamais les workers où tourne le calcul.
 */
function throttle(): Worker {
  return new Worker(
    `const { workerData } = require('node:worker_threads');
     const cell = new Int32Array(new SharedArrayBuffer(4));
     const all = (signal) => workerData.forEach((pid) => { try { process.kill(pid, signal); } catch {} });
     for (;;) { all('SIGSTOP'); Atomics.wait(cell, 0, 0, 12); all('SIGCONT'); Atomics.wait(cell, 0, 0, 4); }`,
    { eval: true, workerData: renderers() },
  );
}
/** Durée d'une boucle fixe dans la page, pour vérifier le ralentissement obtenu. */
const loop = (page: playwright.Page) =>
  page.evaluate<number>(
    `(() => { const t = performance.now(); let x = 0; for (let i = 0; i < 3e8; i++) x += i % 7; return performance.now() - t + x * 0; })()`,
  );

const server = await preview({ preview: { port: 0 }, logLevel: 'error' });
const base = server.resolvedUrls!.local[0];
const executablePath = {
  chromium: undefined,
  firefox: process.env.FIREFOX,
  webkit: process.env.WEBKIT,
}[name];
const browser = await playwright[name].launch({ executablePath });
let failed = false;
try {
  console.log(
    `${name} ${browser.version()}, ${cpus()[0].model}, ${cpus().length} cœurs${slow ? ', processeur ralenti quatre fois : pas un vrai téléphone' : ''}${flag('seul') ? ', un seul worker' : ''}`,
  );
  const context = await browser.newContext({ serviceWorkers: 'block' });
  if (flag('seul'))
    await context.addInitScript(
      `Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => 1 })`,
    );
  const page = await context.newPage();
  await page.goto(`${base}#/etudier`);
  await page.locator('h1').waitFor();
  let brake: Worker | undefined;
  if (slow) {
    const before = await loop(page);
    brake = throttle();
    console.log(`Ralentissement mesuré : ${fr((await loop(page)) / before, 1)} fois`);
  }
  const idle = name === 'chromium' ? memory() : 0;
  let peak = 0;
  const watch = name === 'chromium' ? setInterval(() => (peak = Math.max(peak, memory())), 100) : 0;
  console.log('| Spot | p50 | p99 | Pire image | Écart médian | Étiquettes | Premier chargement |');
  console.log('|---|---|---|---|---|---|---|');
  for (const [kind, line, cards] of SPOTS) {
    const loading = /plus ([\d\s]+) ms de chargement/;
    const first = await ask(page, question(line, cards, count));
    const wait = Number(loading.exec(first.text)?.[1].replace(/\s/g, '') ?? 0);
    const shots: Shot[] = [];
    for (let i = 0; i < count; i++) shots.push(await ask(page, question(line, cards, i)));
    const labels = new Map<string, number>();
    const gaps: number[] = [];
    for (const { text } of shots) {
      const label = /^[^.]+/.exec(text)![0];
      labels.set(label, (labels.get(label) ?? 0) + 1);
      const gap = /([\d,]+)\s% du pot, dans/.exec(text);
      if (gap) gaps.push(Number(gap[1].replace(',', '.')));
    }
    const totals = shots.map((s) => s.total);
    const p99 = at(totals, 0.99);
    failed ||= p99 > 1000;
    // La rivière doit aussi être résolue dans ce temps, à chaque fois.
    if (kind.startsWith('Rivière')) failed ||= labels.get('Résolu') !== count;
    console.log(
      `| ${kind} | ${fr(at(totals, 0.5))} ms | ${fr(p99)} ms | ${fr(Math.max(...shots.map((s) => s.frame)))} ms | ${gaps.length ? `${fr(at(gaps, 0.5), 2)} % du pot` : 'non mesuré'} | ${[...labels].map(([l, n]) => `${l} ${n}`).join(', ')} | ${fr(wait)} ms |`,
    );
  }
  clearInterval(watch);
  // Interrompu en plein arrêt, il laisserait la page figée.
  await brake?.terminate();
  if (brake) renderers().forEach((pid) => process.kill(pid, 'SIGCONT'));
  if (peak)
    console.log(
      `Mémoire de la page : ${fr(idle)} Mo au repos, ${fr(peak)} Mo au plus, solveur compris.`,
    );
  console.log(
    `${count} questions par ligne : avec si peu de mesures, le p99 est la pire ou presque. ${failed ? 'FAIL' : 'PASS'} : p99 sous 1 000 ms, rivières résolues`,
  );
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
