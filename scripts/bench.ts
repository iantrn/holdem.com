/**
 * Mesures de performance, comparées aux budgets d'ARCHITECTURE.md. Environ deux minutes.
 * Calculs dans Node, puis interface construite dans Chromium avec un processeur ralenti quatre fois.
 */
import { cpus } from 'node:os';
import { chromium, type CDPSession, type Page } from '@playwright/test';
import { preview } from 'vite';
import { applyAction } from '../src/domain/hand.ts';
import { rngFrom } from '../src/domain/rng.ts';
import { advise } from '../src/strategy/advice.ts';
import { BOT_IDS, BOTS, decide } from '../src/strategy/bots.ts';
import { deal } from '../src/strategy/simulate.ts';
import { allSpots, questionById } from '../src/training/bank.ts';
import { generateQuestion } from '../src/training/generators.ts';
import { tendencies } from '../src/training/tendencies.ts';
import { handlers } from '../src/workers/handlers.ts';

const PORT = 4179;
const RUNS = 5;
let failed = false;

const sorted = (x: number[]) => [...x].sort((a, b) => a - b);
const quantile = (x: number[], q: number) =>
  sorted(x)[Math.min(x.length - 1, Math.floor(q * x.length))];

function report(name: string, values: number[], budget: number): void {
  const p95 = quantile(values, 0.95);
  const ok = p95 <= budget;
  failed ||= !ok;
  const ms = (x: number) =>
    x < 0.1 ? 'moins de 0,1 ms' : `${x < 10 ? x.toFixed(1).replace('.', ',') : Math.round(x)} ms`;
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${name} : médiane ${ms(quantile(values, 0.5))}, 95e centile ${ms(p95)}, budget ${ms(budget)} (${values.length} mesure${values.length > 1 ? 's' : ''})`,
  );
}

const time = (f: () => unknown): number => {
  const start = performance.now();
  f();
  return performance.now() - start;
};

function engine(): void {
  report(
    'Équité main contre main, exacte, préflop',
    Array.from({ length: RUNS }, () =>
      time(() => handlers.equity({ hands: ['AsKd', 'QhQc'], board: '' })),
    ),
    1500,
  );
  report(
    'Équité range contre range au flop',
    Array.from({ length: RUNS }, () =>
      time(() =>
        handlers.equity({
          hands: [
            '22+, A2s+, KTs+, QTs+, JTs, ATo+, KQo',
            '22+, A2s+, K9s+, Q9s+, J9s+, T9s, A9o+, KJo+',
          ],
          board: 'Js8s4d',
        }),
      ),
    ),
    1000,
  );
  const bots: number[] = [];
  const advices: number[] = [];
  const rng = rngFrom('mesure');
  for (let i = 0; i < 150; i++) {
    let s = deal(new Array<number>(6).fill(10_000), i % 6, rng);
    while (s.status === 'betting') {
      const state = s;
      if (rng.next() < 0.1) advices.push(time(() => advise(state, { seed: String(i) })));
      const start = performance.now();
      const action = decide(state, BOTS[BOT_IDS[(i + state.toAct) % 5]], rng);
      bots.push(performance.now() - start);
      s = applyAction(s, action);
    }
  }
  report('Décision d’un bot', bots, 50);
  report('Conseil sur une décision', advices, 200);
  const spots = allSpots();
  const attempts = Array.from({ length: 5000 }, (_, i) => {
    const kind = (['spot', 'preflop', 'tapis-court'] as const)[i % 3];
    const q = kind === 'spot' ? spots[i % spots.length] : generateQuestion(kind, String(i));
    const choice = i % q.choices.length;
    return {
      ...q,
      at: i,
      mode: 'theme' as const,
      questionId: q.id,
      id: i,
      verdict: q.choices[choice].verdict,
      choice,
      ms: 0,
    };
  });
  report(
    'Sens des erreurs sur 5 000 réponses',
    Array.from({ length: 4 * RUNS }, () => time(() => tendencies(attempts, questionById))),
    200,
  );
}

/** Temps entre un clic et la première image qui montre le résultat. */
async function interaction(page: Page, click: string, expected: string): Promise<number> {
  await page.locator(click).first().waitFor({ timeout: 10_000 });
  // Texte et non fonction : tsx ajoute aux fonctions un appel qui n'existe pas dans la page.
  return page.evaluate<number>(`new Promise((resolve) => {
    const start = performance.now();
    const look = () =>
      requestAnimationFrame(
        document.querySelector(${JSON.stringify(expected)})
          ? () => resolve(performance.now() - start)
          : look,
      );
    document.querySelector(${JSON.stringify(click)}).click();
    look();
  })`);
}

async function ui(): Promise<void> {
  const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'error' });
  const url = `http://localhost:${PORT}/`;
  const browser = await chromium.launch();
  try {
    const load: number[] = [];
    const answer: number[] = [];
    const navigation: number[] = [];
    const step: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      const context = await browser.newContext({
        viewport: { width: 412, height: 839 },
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      const cdp: CDPSession = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.goto(url);
      await page.locator('.porte-forte').waitFor();
      load.push(
        await page.evaluate(
          () =>
            new Promise<number>((resolve) => {
              new PerformanceObserver((list) =>
                resolve(list.getEntries().at(-1)!.startTime),
              ).observe({ type: 'largest-contentful-paint', buffered: true });
            }),
        ),
      );
      await page.goto(`${url}#/exercices/question/spot:tirage-couleur-max-flop`);
      answer.push(await interaction(page, '.choix button', '.correction'));
      await page.goto(`${url}#/analyser/exemple/pot-a-trois`);
      step.push(
        await interaction(page, '.commande-forte', '.commandes button:first-child:enabled'),
      );
      await page.goto(`${url}#/`);
      await page.locator('.porte-forte').waitFor();
      // Une personne lit l'accueil avant de cliquer : les autres écrans se chargent pendant ce temps.
      await page.waitForTimeout(1500);
      navigation.push(
        await interaction(page, '.nav-basse a[href="#/exercices"]', 'a[href*="revision"]'),
      );
      await context.close();
    }
    // Sans ralentissement : un solveur se lance sur un ordinateur.
    const page = await browser.newPage({ serviceWorkers: 'block' });
    const boards = [
      ['rivière', '?tableau=Qs+Jh+2h+8d+3c', 2_000],
      ['turn', '?tableau=Qs+Jh+2h+8d', 10_000],
      ['flop', '', 60_000],
    ] as const;
    // Le temps que voit la personne, du clic à la réponse, calculateurs déjà prêts.
    for (const [street, query] of boards) {
      const times: number[] = [];
      for (let i = 0; i < RUNS; i++) {
        await page.goto(`${url}#/etudier/solveur${query}`);
        await page.getByText(/^Prêt/).waitFor();
        await page.waitForTimeout(300);
        times.push(await interaction(page, 'form button[type=submit]', '.solveur-noeud'));
        await page.goto(url);
        await page.reload();
      }
      report(`Solveur en une seconde, ${street}`, times, 1_000);
    }
    for (const [street, query, budget] of boards) {
      await page.goto(`${url}#/etudier/solveur${query}`);
      await page.getByLabel('Précision').selectOption('0.005');
      await page.getByText(/^Mémoire nécessaire/).waitFor();
      const start = performance.now();
      await page.getByRole('button', { name: 'Résoudre' }).click();
      await page.getByText(/^Écart à l’équilibre/).waitFor({ timeout: 2 * budget });
      report(`Solveur, ${street} à 0,5 % du pot`, [performance.now() - start], budget);
      await page.goto(url);
      await page.reload();
    }
    report('Affichage du contenu principal, processeur ×4', load, 2500);
    report('Répondre à un exercice, processeur ×4', answer, 200);
    report('Avancer d’une étape dans une main, processeur ×4', step, 200);
    report('Changer de rubrique, processeur ×4', navigation, 200);
  } finally {
    await browser.close();
    await server.close();
  }
}

console.log(`Machine : ${cpus()[0].model}, ${cpus().length} cœurs, Node ${process.version}`);
engine();
await ui();
process.exit(failed ? 1 : 0);
