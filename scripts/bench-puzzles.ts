/**
 * Mesures des puzzles dans un navigateur, sur le site construit : `npm run bench:puzzles`.
 *   --navigateur firefox   chromium par défaut ; FIREFOX ou WEBKIT donne un exécutable à part
 *   --fois 100             puzzles demandés par type
 *   --noyau                seulement les calculs de base : évaluateur, abattage, rivière, turn
 *   --module chemin.wasm   avec --noyau, un autre module que celui du site, pour comparer
 * Le délai d'un puzzle va du clic à la première image qui le montre.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import * as playwright from '@playwright/test';
import { preview } from 'vite';
import { AFTER_TABLES } from '../src/strategy/puzzle.ts';
import { memory } from './page-memory.ts';

const option = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : (process.argv[i + 1] ?? '');
};
const flag = (name: string) => process.argv.includes(`--${name}`);
const name = (option('navigateur') ?? 'chromium') as 'chromium' | 'firefox' | 'webkit';
const count = Number(option('fois') ?? 100);

const fr = (x: number, digits = x < 10 ? 1 : 0) => x.toFixed(digits).replace('.', ',');
const at = (list: readonly number[], q: number) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
};
const row = (title: string, list: readonly number[], unit = 'ms') =>
  console.log(
    `| ${title} | ${list.length} | ${fr(at(list, 0.5))} | ${fr(at(list, 0.99))} | ${fr(Math.max(...list))} | ${unit} |`,
  );

/** Calculs de base, sans l'application : seul le module tourne dans la page. */
async function kernel(page: playwright.Page): Promise<void> {
  const own = readdirSync('dist/assets').find((f) => /^puzzle.*\.wasm$/.test(f));
  const bytes = readFileSync(option('module') ?? `dist/assets/${own}`);
  // Écrit en texte : la page n'accepte que du code du site, mais Playwright y exécute le sien.
  const rows = await page.evaluate<Record<string, number[]>>(`(async () => {
    const text = atob(${JSON.stringify(bytes.toString('base64'))});
    const { instance } = await WebAssembly.instantiate(Uint8Array.from(text, (c) => c.charCodeAt(0)));
    const m = instance.exports;
    const time = (f) => { const at = performance.now(); f(); return performance.now() - at; };
    const many = (n, f) => Array.from({ length: n }, (_, i) => time(() => f(i)));
    // Un premier passage laisse le navigateur compiler pour de bon.
    many(3, () => m.bench_solve(0, 4, 5));
    return {
      'Évaluateur, 1 million de mains': many(10, () => m.bench_evaluator(1e6)),
      'Abattage range contre range, 1 000 fois': many(20, () => m.bench_showdown(1000)),
      'Rivière, 100 itérations': many(100, (i) => m.bench_solve(i, 5, 100)),
      'Rivière, 2 000 itérations, le plus permis': many(20, (i) => m.bench_solve(i, 5, 2000)),
      'Turn, 60 itérations': many(12, (i) => m.bench_solve(i, 4, 60)),
      'Mémoire du module, Mo': [m.memory.buffer.byteLength / 1e6],
    };
  })()`);
  // Chaque table comme l'application la lit : téléchargement local, décompression, lecture par le module.
  const tables = await page.evaluate<Record<string, number[]>>(`(async () => {
    const text = atob(${JSON.stringify(bytes.toString('base64'))});
    const { instance } = await WebAssembly.instantiate(Uint8Array.from(text, (c) => c.charCodeAt(0)));
    const m = instance.exports;
    const out = {};
    const files = ${JSON.stringify([['Table préflop, lecture', 'preflop.bin'], ...AFTER_TABLES.map((f) => [`Table ${f}, lecture`, f])])};
    for (const [i, [title, file]] of files.entries()) {
      out[title] = [];
      for (let k = 0; k < 10; k++) {
        const at = performance.now();
        const answer = await fetch('tables/puzzles/' + file + '.tab', { cache: 'no-store' });
        const plain = answer.body.pipeThrough(new DecompressionStream('gzip'));
        const data = new Uint8Array(await new Response(plain).arrayBuffer());
        const where = m.puzzle_input(data.length);
        new Uint8Array(m.memory.buffer, where, data.length).set(data);
        if (!(i ? m.puzzle_flops(i - 1) : m.puzzle_preflop())) throw new Error(file);
        out[title].push(performance.now() - at);
      }
    }
    out['Mémoire du module avec toutes les tables, Mo'] = [m.memory.buffer.byteLength / 1e6];
    return out;
  })()`);
  for (const [title, list] of Object.entries({ ...rows, ...tables }))
    row(title, list, title.endsWith('Mo') ? 'Mo' : 'ms');
}

interface Shot {
  ms: number;
  /** Plus longue image pendant l'attente. */
  frame: number;
  /** `null` : l'écran dit que cette graine ne donne pas de puzzle. */
  puzzle: string | null;
}
/** Fait `action`, puis attend un autre puzzle que celui affiché. */
const next = (page: playwright.Page, action: string) =>
  page.evaluate<Shot>(`new Promise((resolve, reject) => {
    const shown = () => document.querySelector('[data-puzzle] .choix') && document.querySelector('[data-puzzle]').dataset.puzzle;
    const before = shown();
    const start = performance.now();
    let last = start, frame = 0;
    const press = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text).click();
    ${action};
    const look = () => {
      const now = performance.now();
      frame = Math.max(frame, now - last);
      last = now;
      const puzzle = shown();
      if (puzzle && puzzle !== before) resolve({ ms: now - start, frame, puzzle });
      else if (!puzzle && document.body.innerText.includes('ne peut plus être rejoué')) resolve({ ms: now - start, frame, puzzle: null });
      else if (now - start > 60000) reject(new Error('Aucun puzzle en une minute.'));
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  })`);
/** Joue le puzzle affiché puis demande le suivant : le délai part de ce second clic. */
const play = async (page: playwright.Page): Promise<Shot> => {
  await page.evaluate(`document.querySelector('.choix button').click()`);
  // Rangé dans « Détails » tant que la main peut continuer : il s'actionne sans déplier.
  await page
    .getByRole('button', { name: 'Puzzle suivant', includeHidden: true })
    .waitFor({ state: 'attached' });
  return next(page, `press('Puzzle suivant')`);
};
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function gate(browser: playwright.Browser, base: string): Promise<boolean> {
  const limits: [string, number, number][] = [];
  const must = (title: string, list: number[], limit: number) => {
    row(title, list);
    limits.push([title, at(list, 0.99), limit]);
  };
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // À froid : rien en cache, module et tables à télécharger depuis ce serveur local.
  const cold: number[] = [];
  const again: number[] = [];
  for (let i = 0; i < 5; i++) {
    const one = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const p = await one.newPage();
    await p.goto(base);
    await p.getByRole('heading', { level: 1 }).waitFor();
    cold.push((await next(p, `location.hash = '#/puzzles'`)).ms);
    // Deuxième visite : l'application et les tables sortent du cache.
    await pause(1500);
    await p.goto(base);
    await p.reload();
    await p.getByRole('heading', { level: 1 }).waitFor();
    again.push((await next(p, `location.hash = '#/puzzles'`)).ms);
    await one.close();
  }
  row('Premier puzzle, rien en cache', cold);
  row('Premier puzzle, visite suivante', again);

  let peak = 0;
  const watch =
    name === 'chromium' ? setInterval(() => (peak = Math.max(peak, memory())), 250) : undefined;
  await page.goto(`${base}#/puzzles`);
  await page.locator('[data-puzzle] .choix').waitFor();
  const frames: number[] = [];
  const sides = { Préflop: [] as Shot[], Postflop: [] as Shot[] };
  for (const [side, shots] of Object.entries(sides)) {
    await next(page, `press('${side}')`).catch(() => undefined);
    for (let i = 0; i < count; i++) {
      // Un joueur rapide : deux secondes par décision.
      await pause(2000);
      shots.push(await play(page));
    }
    must(
      `${side}, joueur qui répond en 2 s`,
      shots.map((s) => s.ms),
      100,
    );
    frames.push(...shots.map((s) => s.frame));
  }

  // Sans aucune pause : la réserve se vide.
  const rush: number[] = [];
  for (let i = 0; i < count; i++) {
    const shot = await next(page, `press('${i % 2 ? 'Postflop' : 'Préflop'}')`);
    rush.push(shot.ms);
    frames.push(shot.frame);
  }
  must('Changements de type sans pause', rush, 100);
  const drain: number[] = [];
  for (let i = 0; i < count; i++) drain.push((await play(page)).ms);
  must('Postflop enchaîné sans réfléchir', drain, 100);

  // Un puzzle précis, comme depuis le bilan : aucune réserve ne l'attend.
  const review = async (scenes: readonly string[], times: number): Promise<number[]> => {
    const list: number[] = [];
    for (let i = 0; list.length < times; i++) {
      await pause(200);
      const where = `#/puzzles/revoir/${scenes[i % scenes.length]}/${i}`;
      const shot = await next(page, `location.hash = '${where}'`);
      if (shot.puzzle) list.push(shot.ms);
      else console.log(`${where} : graine sans puzzle, une autre la remplace`);
    }
    return list;
  };
  must('Revoir un puzzle lu dans une table', await review(['ouverture', 'cbet', 'trois'], 60), 100);
  row('Revoir un puzzle de turn', await review(['barrel', 'defense-barrel', 'probe'], 30));

  // Images pendant que les workers remplissent la réserve.
  const smooth = await page.evaluate<number[]>(`new Promise((resolve) => {
    const out = [];
    let last = performance.now();
    const start = last;
    const look = () => {
      const now = performance.now();
      out.push(now - last);
      last = now;
      if (now - start > 5000) resolve(out); else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  })`);
  must('Durée d’une image pendant les calculs', smooth, 50);
  row('Plus longue image à chaque changement', frames);
  clearInterval(watch);
  if (peak) row('Mémoire de la page au plus, solveur compris', [peak], 'Mo');
  if (errors.length) console.log(`Erreurs dans la page : ${errors.join(' ; ')}`);
  await context.close();
  console.log('');
  for (const [title, value, limit] of limits)
    console.log(
      `${value < limit ? 'PASSE' : 'ÉCHOUE'}  ${title} : p99 ${fr(value)} ms, limite ${limit} ms`,
    );
  return limits.every(([, value, limit]) => value < limit) && !errors.length;
}

const server = await preview({ preview: { port: 0 }, logLevel: 'error' });
const base = server.resolvedUrls!.local[0];
const executablePath = {
  chromium: undefined,
  firefox: process.env.FIREFOX,
  webkit: process.env.WEBKIT,
}[name];
const browser = await playwright[name].launch(executablePath ? { executablePath } : {});
let passed = true;
try {
  console.log(`${name} ${browser.version()}, ${cpus()[0].model}, ${cpus().length} cœurs\n`);
  console.log('| Mesure | Nombre | p50 | p99 | Pire | |\n| --- | --- | --- | --- | --- | --- |');
  if (flag('noyau')) {
    const page = await browser.newPage();
    await page.goto(base);
    await kernel(page);
  } else passed = await gate(browser, base);
} finally {
  await browser.close();
  await new Promise((done) => server.httpServer.close(done));
}
process.exit(passed ? 0 : 1);
