import { expect, test, type Page } from '@playwright/test';

const after = (page: Page) => page.getByRole('group', { name: 'Après la main' });
const mine = (page: Page) => page.getByText('À vous de parler.');
const review = (page: Page) =>
  page.locator('section', { has: page.getByRole('heading', { name: 'Vos décisions' }) });

async function start(page: Page, stack = '100') {
  await page.goto('/#/jouer');
  await page.getByText('Régler la table').click();
  await page.getByRole('combobox', { name: 'Adversaires' }).selectOption('0');
  await page.getByRole('combobox', { name: 'Tapis au départ' }).selectOption(stack);
  await page.getByRole('button', { name: 'Distribuer une main' }).click();
}
/** Joue la main jusqu'au bout avec la première action de la liste qui est permise. */
async function finish(page: Page, wanted: RegExp[]) {
  for (let n = 0; n < 20; n++) {
    await expect(mine(page).or(after(page)).first()).toBeVisible({ timeout: 30_000 });
    if (await after(page).isVisible()) return;
    for (const name of wanted) {
      const button = page.locator('.jeu-table').getByRole('button', { name });
      if (!(await button.count())) continue;
      const log = await page.locator('.jeu-cote').innerText();
      await button.first().click();
      await expect(page.locator('.jeu-cote')).not.toHaveText(log);
      // Deux clics rapprochés passent pour un double clic.
      await page.waitForTimeout(320);
      break;
    }
  }
  throw new Error('La main ne finit pas.');
}
async function reviewed(page: Page) {
  await expect(review(page)).toBeVisible();
  await expect(review(page).getByText('Relecture en cours…')).toBeHidden({ timeout: 60_000 });
}
const kept = (page: Page) =>
  page.evaluate(async () => {
    const base = await new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open('holdem-solo');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(new Error('base fermée'));
    });
    const all = await new Promise<{ source: string; position: string }[]>((ok) => {
      const r = base.transaction('decisions').objectStore('decisions').getAll();
      r.onsuccess = () => ok(r.result as { source: string; position: string }[]);
    });
    base.close();
    return all;
  });
const PASSIVE = [/Parole/, /Suivre/];

test('une main contre le solveur : aucune aide pendant, chaque décision relue après', async ({
  page,
}) => {
  test.slow();
  await start(page);
  await expect(mine(page).or(after(page)).first()).toBeVisible({ timeout: 30_000 });
  if (await mine(page).isVisible()) {
    await expect(page.getByRole('button', { name: /indice/i })).toHaveCount(0);
    await expect(review(page)).toHaveCount(0);
  }
  await finish(page, PASSIVE);
  await reviewed(page);
  const notes = review(page).locator('.bilan > li');
  // Le bot s'est couché d'entrée : la main suivante donne la parole.
  for (let n = 0; n < 5 && !(await notes.count()); n++) {
    await page.getByRole('button', { name: /Main suivante/ }).click();
    await expect(review(page)).toBeHidden();
    await finish(page, PASSIVE);
    await reviewed(page);
  }
  expect(await notes.count()).toBeGreaterThan(0);
  // Un doute se lit sans ouvrir la décision.
  for (const row of await notes.locator('summary').all())
    await expect(row).toContainText(/Recommandé|Acceptable|Erreur|plutôt|incertain|non notée/);
  await expect(notes.first()).toContainText(/Le solveur|ne chiffre pas|solution n’amène/);
  await expect(review(page)).toContainText('Solveur.');
  // La relecture survit au rechargement, sans nouveau calcul.
  const text = await notes.allInnerTexts();
  await page.reload();
  await expect(notes).toHaveCount(text.length);
  expect(await notes.allInnerTexts()).toEqual(text);
});

test('se coucher trop souvent : la main coûteuse est gardée, une seule fois, et se rouvre', async ({
  page,
}) => {
  test.slow();
  await start(page);
  // Se coucher toujours : la première bonne main donne une erreur nette.
  for (let n = 0; ; n++) {
    if (n === 25) throw new Error('Aucune erreur en vingt-cinq mains.');
    await finish(page, [/Se coucher/, /Parole/]);
    await reviewed(page);
    if (await review(page).getByText('Erreur', { exact: true }).count()) break;
    await page.getByRole('button', { name: /Main suivante/ }).click();
    await expect(review(page)).toBeHidden();
  }
  const before = await kept(page);
  expect(before.length).toBeGreaterThan(0);
  expect(before.every((d) => d.source === 'main' && d.position.startsWith('duel-'))).toBe(true);

  // La même donne, rejouée, ne compte plus.
  await page.getByText('Autres actions').click();
  await page.getByRole('button', { name: 'Rejouer la même donne' }).click();
  await finish(page, [/Se coucher/, /Parole/]);
  await reviewed(page);
  expect(await kept(page)).toHaveLength(before.length);

  await page.getByText('Autres actions').click();
  await page.getByRole('button', { name: 'Changer de table' }).click();
  const costly = page.locator('section', {
    has: page.getByRole('heading', { name: 'Vos mains les plus coûteuses' }),
  });
  await costly.getByRole('button').first().click();
  await expect(review(page).locator('li[data-verdict="mistake"]').first()).toBeVisible();

  await page.goto('/#/puzzles/bilan');
  await expect(page.getByRole('heading', { name: 'Progression' })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Position', exact: true }).click();
  await expect(page.getByText(/tête-à-tête/).first()).toBeVisible();
});

test.describe('hors ligne', () => {
  test.use({ serviceWorkers: 'allow' });
  test('une main se joue et se relit sans réseau', async ({ page, context }) => {
    test.slow();
    await start(page, '40');
    await finish(page, PASSIVE);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), {
        timeout: 30_000,
      })
      .toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(after(page)).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /Main suivante/ }).click();
    await expect(after(page)).toBeHidden();
    await finish(page, PASSIVE);
    await reviewed(page);
    expect(await review(page).locator('.bilan > li').count()).toBeGreaterThan(0);
  });
});
