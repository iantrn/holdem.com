/**
 * Joue tout le mode Puzzles sur un site construit pour l'occasion, sur ordinateur, téléphone de 360 px et
 * iPad en portrait et en paysage : `npx tsx scripts/parcours-puzzles.ts`. S'arrête à la première anomalie.
 *   --captures docs/puzzles/captures   écrit aussi les captures, à ouvrir et à relire
 * Construit dans un dossier neuf et servi sur un port libre : jamais un ancien aperçu.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, devices, expect, type Page } from '@playwright/test';
import { build, preview } from 'vite';

const at = process.argv.indexOf('--captures');
const captures = at < 0 ? undefined : process.argv[at + 1];
if (captures) mkdirSync(captures, { recursive: true });

const outDir = mkdtempSync(join(tmpdir(), 'parcours-'));
await build({ build: { outDir, emptyOutDir: true }, logLevel: 'error' });
const server = await preview({ build: { outDir }, preview: { port: 0 }, logLevel: 'error' });
const base = server.resolvedUrls!.local[0];
const served = await (await fetch(base)).text();
const fresh = readdirSync(join(outDir, 'assets')).filter((f) => /^index-.*\.js$/.test(f));
if (
  served !== readFileSync(join(outDir, 'index.html'), 'utf8') ||
  !fresh.some((f) => served.includes(f))
)
  throw new Error('Le serveur ne sert pas le site qui vient d’être construit.');

const FORMATS = [
  { name: 'ordinateur', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  {
    name: 'telephone',
    viewport: { width: 360, height: 740 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  },
  { name: 'ipad-portrait', ...devices['iPad Pro 11'] },
  { name: 'ipad-paysage', ...devices['iPad Pro 11 landscape'] },
];

const choices = (page: Page) => page.locator('.choix button');
const puzzle = (page: Page) => page.locator('[data-puzzle]');
const go = async (page: Page, route: string) => {
  await page.goto(`${base}#${route}`);
  await expect(choices(page).first()).toBeVisible({ timeout: 30_000 });
};
/** Répond, et rend le verdict lu. */
const answer = async (page: Page, i = 0) => {
  await choices(page).nth(i).click();
  await expect(page.locator('#puzzle-verdict')).toBeFocused();
  await expect(page.getByText('Suite du coup en calcul…')).toBeHidden({ timeout: 20_000 });
  return (await page.locator('#puzzle-verdict').innerText()).trim();
};
/** Ouvre un volet de la correction. */
const unfold = (page: Page, title: string) =>
  page.locator('.puzzle-correction .volet > summary', { hasText: title }).click();
/** Rien ne dépasse de l'écran, et aucun texte n'est coupé dans les boutons et les plaques. */
const inspect = async (page: Page, where: string) => {
  const faults = await page.evaluate(() => {
    const out: string[] = [];
    const wide = document.documentElement.scrollWidth - window.innerWidth;
    if (wide > 0) out.push(`défilement horizontal de ${wide} px`);
    // Le jeton du bouton dépasse exprès de sa plaque : seuls les éléments qui portent du texte comptent.
    for (const e of document.querySelectorAll<HTMLElement>(
      '.choix button, h1, h2, .place-plaque *, .place-mise, .table-pot',
    ))
      if (e.childElementCount === 0 && e.clientWidth && e.scrollWidth > e.clientWidth + 1)
        out.push(`texte coupé : ${e.innerText}`);
    return out;
  });
  if (faults.length) throw new Error(`${where} : ${faults.join(' ; ')}`);
};
/** Une graine du scénario qui donne la rue et le nombre de places voulus. */
const find = async (page: Page, scene: string, seats: number, street: RegExp) => {
  for (let seed = 1; seed <= 200; seed++) {
    await go(page, `/puzzles/revoir/${scene}/${seed}`);
    await expect(puzzle(page)).toHaveAttribute('data-puzzle', `${scene}:${seed}`);
    const shown = Number(await page.locator('.puzzle .table').getAttribute('data-seats'));
    if (shown === seats && street.test(await page.locator('h2').first().innerText())) return seed;
  }
  throw new Error(`${scene} : pas de table à ${seats}`);
};

const browser = await chromium.launch();
try {
  for (const { name, ...format } of FORMATS) {
    const context = await browser.newContext({ ...format, locale: 'fr-FR', acceptDownloads: true });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const shot = async (title: string, whole = false) => {
      await inspect(page, `${name}, ${title}`);
      if (captures)
        await page.screenshot({
          path: join(captures, `${name}-${title}.jpg`),
          type: 'jpeg',
          quality: 70,
          fullPage: whole,
        });
    };
    const done: string[] = [];

    // Tables : 2, 6 et 9 joueurs, puis chaque rue.
    for (const [scene, seats, street, title] of [
      ['defense-blinde', 2, /^Préflop/, 'preflop-2-joueurs'],
      ['ouverture', 6, /^Préflop/, 'preflop-6-joueurs'],
      ['squeeze', 9, /^Préflop/, 'preflop-9-joueurs'],
      ['cbet', 6, /^Flop/, 'flop-6-joueurs'],
      ['barrel', 6, /^Turn/, 'turn-6-joueurs'],
      ['bluff-catch', 6, /^Rivière/, 'riviere-6-joueurs'],
      ['trois', 6, /^Rivière/, 'riviere-a-trois'],
    ] as const) {
      const seed = await find(page, scene, seats, street);
      await shot(title);
      done.push(`${title} (graine ${seed})`);
    }

    // Classique, des deux côtés, avec une erreur, sa correction et la cote qui change.
    await go(page, '/puzzles');
    const rating = await page.locator('.puzzle-cote').innerText();
    for (const side of ['Préflop', 'Postflop']) {
      await page.getByRole('button', { name: side, exact: true }).click();
      let wrong = false;
      for (let i = 0; i < 40 && !wrong; i++) {
        await expect(page.locator('h2').first()).toHaveText(
          side === 'Préflop' ? /^Préflop/ : /^(Flop|Turn|Rivière)/,
          { timeout: 20_000 },
        );
        wrong = (await answer(page, i % 2)) === 'Erreur';
        if (wrong) {
          const title = side === 'Préflop' ? 'correction-preflop' : 'correction-postflop';
          // D'abord ce que l'on voit sans rien toucher, puis tout le reste, volets ouverts.
          await expect(page.locator('.frequences li').first()).toBeInViewport();
          await shot(title);
          for (const panel of ['Pourquoi', 'Détails']) await unfold(page, panel);
          await expect(page.locator('.puzzle-actions tbody tr').first()).toBeVisible();
          await shot(`${title}-volets`, true);
        }
        // Pendant le calcul de la suite, aucun bouton n'est proposé.
        await expect(page.getByText('Suite du coup en calcul…')).toBeHidden({ timeout: 20_000 });
        const next = page.getByRole('button', { name: 'Puzzle suivant' });
        const more = page.getByRole('button', { name: 'Continuer la main' });
        if (await more.isVisible()) {
          await more.click();
          await expect(choices(page).first()).toBeVisible();
          await answer(page);
        }
        if (await next.isVisible()) await next.click();
        else await page.goto(`${base}#/puzzles/bilan`).then(() => go(page, '/puzzles'));
        await expect(choices(page).first()).toBeVisible({ timeout: 20_000 });
      }
      if (!wrong) throw new Error(`${side} : aucune erreur en quarante puzzles`);
    }
    await expect(page.locator('.puzzle-cote')).not.toHaveText(rating);
    done.push('classique');

    // Grille 13 × 13 de la range adverse.
    await go(page, '/puzzles/revoir/bluff-catch/3');
    await answer(page);
    await unfold(page, 'Pourquoi');
    const grid = page.getByRole('img', { name: /^Range de .* selon la solution$/ });
    await grid.scrollIntoViewIfNeeded();
    expect(await grid.locator('> *').count()).toBeGreaterThanOrEqual(1);
    await shot('grille-13x13');

    // Série.
    await page.goto(`${base}#/puzzles/serie`);
    await page.getByRole('button', { name: '3 minutes' }).click();
    await page.getByRole('button', { name: 'Démarrer la série' }).click();
    for (let wrong = 0, k = 0; wrong < 3; k++) {
      await expect(choices(page).first()).toBeVisible({ timeout: 20_000 });
      if ((await answer(page, k % 2)) === 'Erreur') wrong++;
      if (k === 0) await shot('serie');
      await page
        .getByRole('button', { name: wrong < 3 ? 'Puzzle suivant' : 'Voir le résultat' })
        .click();
    }
    await expect(page.getByRole('heading', { name: 'Trois erreurs' })).toBeVisible();
    done.push('série');

    // Puzzle du jour : le même après rechargement.
    await go(page, '/puzzles/jour');
    const today = await puzzle(page).getAttribute('data-puzzle');
    await answer(page);
    await page.reload();
    await expect(puzzle(page)).toHaveAttribute('data-puzzle', today!, { timeout: 20_000 });
    done.push('du jour');

    // Par thème.
    await page.goto(`${base}#/puzzles/theme`);
    await expect(page.getByRole('link', { name: /Défendre au flop/ })).toBeVisible();
    await shot('themes');
    await page.getByRole('link', { name: /Défendre au flop/ }).click();
    await expect(puzzle(page)).toHaveAttribute('data-puzzle', /^defense-cbet:/, {
      timeout: 20_000,
    });
    await answer(page);
    done.push('par thème');

    // Historique du coup : reculer puis revenir, avant de répondre.
    await go(page, '/puzzles/revoir/barrel/5');
    await page.getByRole('button', { name: 'Précédent', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Suivant', exact: true })).toBeEnabled();
    await shot('navigation');
    done.push('historique');

    // Bilan, puis export et import.
    await page.goto(`${base}#/puzzles/bilan`);
    await page.getByRole('button', { name: 'Mélangé', exact: true }).click();
    const line = page.locator('.bandeau');
    await expect(line).toContainText(/Cote préflop[^]*Puzzles joués\s*[1-9]/);
    const before = await line.innerText();
    await shot('bilan');
    await page.goto(`${base}#/parametres`);
    const saved = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exporter mes données' }).click();
    const file = await (await saved).path();
    // Un autre navigateur, vide : tout doit venir du fichier.
    const other = await browser.newContext({ ...format, locale: 'fr-FR' });
    const clean = await other.newPage();
    await clean.goto(`${base}#/parametres`);
    await clean.getByLabel('Fichier d’export').setInputFiles(file);
    await clean.getByRole('button', { name: 'Remplacer mes données' }).click();
    await clean.getByRole('button', { name: 'Remplacer', exact: true }).click();
    await expect(clean.getByText('Données importées.')).toBeVisible({ timeout: 20_000 });
    await clean.goto(`${base}#/puzzles/bilan`);
    await expect(clean.locator('.bandeau')).toBeVisible({ timeout: 20_000 });
    expect(await clean.locator('.bandeau').innerText()).toBe(before);
    await other.close();
    done.push('export et import');

    // Hors ligne, après cette première visite.
    await page.evaluate('navigator.serviceWorker.ready');
    await expect
      .poll(
        () =>
          page.evaluate(`(async () => {
            const names = (await caches.keys()).filter((k) => k.startsWith('holdem-puzzles-'));
            return (await Promise.all(names.map(async (n) => (await (await caches.open(n)).keys()).length))).reduce((a, b) => a + b, 0);
          })()`),
        { timeout: 30_000 },
      )
      .toBe(8);
    await context.setOffline(true);
    errors.length = 0;
    await page.reload();
    for (const route of [
      '/puzzles',
      '/puzzles/jour',
      '/puzzles/theme/bluff',
      '/puzzles/theme/cbet',
    ]) {
      await go(page, route);
      await answer(page);
    }
    await page.goto(`${base}#/puzzles/serie`);
    await page.getByRole('button', { name: 'Démarrer la série' }).click();
    await expect(choices(page).first()).toBeVisible({ timeout: 20_000 });
    await answer(page);
    done.push('hors ligne');
    if (errors.length) throw new Error(`${name} : ${errors.join(' ; ')}`);
    console.log(`PASSE  ${name} : ${done.join(', ')}`);
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
  rmSync(outDir, { recursive: true, force: true });
}
