import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const DAY = 86_400_000;
const choices = (page: Page) => page.locator('.choix button');
const section = (page: Page, name: string) =>
  page.locator('section', { has: page.getByRole('heading', { name, exact: true }) });

interface Row {
  concept: string;
  bad: number;
  good: number;
  daysAgo?: number;
}
/** Écrit des décisions passées dans la base, comme l'auraient fait des puzzles joués. */
async function remember(page: Page, rows: Row[]) {
  await page.goto('/#/puzzles/bilan');
  await expect(page.getByRole('heading', { name: 'Vos points faibles' })).toBeVisible({
    timeout: 20_000,
  });
  await page.evaluate(
    async ({ rows, DAY }) => {
      const base = await new Promise<IDBDatabase>((ok, no) => {
        const r = indexedDB.open('holdem-solo');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => no(new Error('base fermée'));
      });
      const tx = base.transaction('decisions', 'readwrite');
      let n = 0;
      for (const { concept, bad, good, daysAgo = 0 } of rows)
        for (let i = 0; i < bad + good; i++)
          tx.objectStore('decisions').put({
            id: `ancienne-${n++}`,
            // Les erreurs d'abord : une bonne réponse avant l'échéance ne change pas le rappel.
            at: Date.now() - daysAgo * DAY - 1e6 + n,
            source: 'puzzle',
            concept,
            position: n % 2 ? 'BB' : 'BTN',
            street: 'river',
            verdict: i < bad ? 'mistake' : 'best',
            error: i < bad ? (i % 3 ? 'agressif' : 'passif') : null,
            loss: i < bad ? 90 : 0,
          });
      await new Promise((ok) => (tx.oncomplete = ok));
      base.close();
    },
    { rows, DAY },
  );
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Vos points faibles' })).toBeVisible({
    timeout: 20_000,
  });
}

test('moins de vingt décisions : pas assez de données', async ({ page }) => {
  await remember(page, [{ concept: 'bluff', bad: 19, good: 0 }]);
  await expect(section(page, 'Vos points faibles')).toContainText(
    'Pas assez de données : 19 sur 20 décisions.',
  );
  const row = section(page, 'Progression').getByRole('row', { name: /^Bluff/ });
  await expect(row).toContainText('pas assez de données');
  await expect(row).not.toContainText('%');
});

test('un point faible ressort, et ses puzzles sont proposés', async ({ page }) => {
  await remember(page, [
    { concept: 'bluff', bad: 14, good: 10, daysAgo: 3 },
    { concept: 'ouverture', bad: 0, good: 30 },
  ]);
  const weak = section(page, 'Vos points faibles');
  await expect(weak.getByRole('listitem').filter({ hasText: 'Bluff' })).toContainText(
    '14 erreurs sur 24 décisions, le plus souvent : trop agressif.',
  );
  await expect(weak).not.toContainText('Ouverture');
  await expect(weak).toContainText('Bluff dès maintenant');
  const progress = section(page, 'Progression');
  await expect(progress.getByRole('row', { name: /^Bluff/ })).toContainText('58 % (39 à 76 %)');
  await progress.getByRole('button', { name: 'Erreur' }).click();
  await expect(progress.getByRole('row', { name: /^Trop agressif/ })).toContainText('0,9 bb');
  await weak.getByRole('link', { name: 'Travailler mes faiblesses' }).click();
  await expect(choices(page).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Bluff : raté il y a quelque temps')).toBeVisible();
  await expect(page.locator('[data-puzzle]')).toHaveAttribute('data-puzzle', /^bluff:/);
});

test('Statistiques montre les deux sources, nommées et jamais additionnées', async ({ page }) => {
  await page.goto('/#/exercices/question/spot:riviere-tirage-pique-manque');
  await choices(page).first().click();
  await expect(page.locator('.correction')).toBeVisible();
  await remember(page, [
    { concept: 'bluff', bad: 14, good: 10 },
    { concept: 'ouverture', bad: 0, good: 5 },
  ]);
  // Le Bilan y mène.
  await page.getByRole('link', { name: 'Tous vos résultats, exercices compris' }).click();
  const sources = section(page, 'Par source');
  await expect(sources.getByRole('row', { name: /^Exercices/ })).toContainText('sur 1, trop peu');
  await expect(sources.getByRole('row', { name: /^Puzzles/ })).toContainText(
    /52\s% \(34 à 69\s%\)/,
  );
  await expect(sources.getByRole('row', { name: /^Puzzles/ })).toContainText('29');
  const work = section(page, 'À travailler');
  await expect(work.getByRole('listitem').filter({ hasText: 'Bluff' })).toContainText(
    /Puzzles et tête-à-tête\s: 14 erreurs sur 24/,
  );
  // Une colonne par source : la réponse aux exercices ne change pas le taux des puzzles.
  const row = section(page, 'Par thème').getByRole('row', { name: /^Bluff/ });
  await expect(row.getByRole('cell').nth(0)).toContainText('sur 1');
  await expect(row.getByRole('cell').nth(1)).toContainText(/42\s% \(24 à 61\s%\)/);
  await expect(row.getByRole('cell').nth(1)).toContainText('24 réponses');
});

test('un thème devient acquis avec assez de réponses, puis redescend après des erreurs', async ({
  page,
}) => {
  const row = section(page, 'Par thème').getByRole('row', { name: /^Bluff/ });
  await remember(page, [{ concept: 'bluff', bad: 0, good: 19, daysAgo: 3 }]);
  await page.goto('/#/statistiques');
  await expect(row).toContainText('19 réponses');
  await expect(row.locator('.verdict')).toHaveCount(0);
  await expect(page.locator('.bandeau')).toContainText(/Thèmes acquis\s*0 sur/);
  await remember(page, [{ concept: 'bluff', bad: 0, good: 20, daysAgo: 3 }]);
  await page.goto('/#/statistiques');
  await expect(row.getByRole('rowheader')).toContainText('Acquis');
  await expect(page.locator('.bandeau')).toContainText(/Thèmes acquis\s*1 sur/);
  await remember(page, [
    { concept: 'bluff', bad: 14, good: 0 },
    { concept: 'bluff', bad: 0, good: 20, daysAgo: 3 },
  ]);
  await page.goto('/#/statistiques?periode=tout');
  await expect(row.getByRole('rowheader')).toContainText('À renforcer');
});

test('un puzzle joué s’ajoute aux statistiques ; refait ou avec l’indice, non', async ({
  page,
}) => {
  const count = async () => {
    await page.goto('/#/puzzles/bilan');
    const text = await section(page, 'Vos points faibles').innerText({ timeout: 20_000 });
    return Number(/(\d+) sur 20 décisions/.exec(text)![1]);
  };
  await page.goto('/#/puzzles/faiblesses');
  await page.getByRole('button', { name: 'Préflop', exact: true }).click();
  await expect(choices(page).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('voici un thème que vous jouez peu')).toBeVisible();
  const played = (await page.locator('[data-puzzle]').getAttribute('data-puzzle'))!;
  await choices(page).first().click();
  await expect(page.locator('#puzzle-verdict')).toBeVisible();
  expect(await count()).toBe(1);
  // Le même, refait depuis son adresse.
  await page.goto(`/#/puzzles/revoir/${played.replace(':', '/')}`);
  await choices(page).last().click();
  await expect(page.locator('#puzzle-verdict')).toBeVisible();
  expect(await count()).toBe(1);
  await page.goto('/#/puzzles');
  await expect(choices(page).first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Indice' }).click();
  await choices(page).first().click();
  await expect(page.locator('#puzzle-verdict')).toBeVisible();
  expect(await count()).toBe(1);
});

test('l’export contient les décisions, et l’import les rend', async ({ page }) => {
  await remember(page, [{ concept: 'bluff', bad: 14, good: 10 }]);
  await page.goto('/#/parametres');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter mes données' }).click();
  const text = readFileSync(await (await download).path());
  await page.getByRole('button', { name: 'Effacer toutes mes données' }).click();
  await page.getByRole('button', { name: 'Tout effacer' }).click();
  await expect(page.getByText('Toutes les données sont effacées.')).toBeVisible();
  await page.goto('/#/puzzles/bilan');
  const weak = section(page, 'Vos points faibles');
  await expect(weak).toContainText('0 sur 20 décisions', { timeout: 20_000 });
  await page.goto('/#/parametres');
  await page
    .getByLabel('Fichier d’export')
    .setInputFiles({ name: 'export.json', mimeType: 'application/json', buffer: text });
  await page.getByRole('button', { name: 'Remplacer mes données' }).click();
  await page.getByRole('button', { name: 'Remplacer', exact: true }).click();
  await expect(page.getByText('Données importées.')).toBeVisible();
  await page.goto('/#/puzzles/bilan');
  await expect(weak).toContainText('14 erreurs sur 24 décisions', { timeout: 20_000 });
});
