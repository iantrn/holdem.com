import { expect, test, type Page } from '@playwright/test';

/** Joue passivement jusqu'à la fin de la main. */
async function finish(page: Page) {
  const outcome = page.locator('.resultat');
  const passive = page.getByRole('button', { name: /Parole|^C Suivre|^Suivre/ });
  for (let i = 0; i < 40; i++) {
    await expect(outcome.or(passive.first())).toBeVisible({ timeout: 15_000 });
    if (await outcome.isVisible()) return;
    await page.keyboard.press('c');
    await page.waitForTimeout(150);
  }
}

test('jouer une main guidée, la relire, passer à la suivante', async ({ page }) => {
  await page.goto('/#/jouer');
  await page.locator('select').first().selectOption('2');
  await page.getByLabel('Adversaires rapides').check();
  await page.getByRole('button', { name: 'Distribuer une main' }).click();
  await finish(page);
  await expect(page.locator('.resultat')).toContainText(/remporte|partagés/);

  await page.getByRole('button', { name: 'Main suivante' }).click();
  await expect(page.locator('.resultat')).toBeHidden();
  await finish(page);
  await page.getByRole('button', { name: 'Enregistrer et relire' }).click();
  await expect(page).toHaveURL(/analyser\/main\//);
  await expect(page.getByRole('heading', { name: 'Vos décisions' })).toBeVisible();
  await page.goto('/#/analyser');
  await expect(page.getByRole('link', { name: /Main contre des bots/ })).toBeVisible();
});

test('la main en cours survit au rechargement', async ({ page }) => {
  await page.goto('/#/jouer?spot=tirage-couleur-max-flop');
  await page.getByRole('button', { name: 'Commencer' }).click();
  await expect(page.getByText('À vous de parler.')).toBeVisible();
  await page.getByRole('button', { name: 'Voir un indice' }).click();
  await expect(page.getByRole('heading', { name: 'Ce qui est certain' })).toBeVisible();
  const board = await page.locator('.table-tableau').innerText();
  await page.reload();
  await expect(page.getByText('À vous de parler.')).toBeVisible();
  expect(await page.locator('.table-tableau').innerText()).toBe(board);
  await page.getByRole('button', { name: /Se coucher/ }).click();
  await expect(page.locator('.avis')).toContainText('Se coucher');
  await expect(page.locator('.resultat')).toContainText(/remporte|partagés/);
  await page.getByRole('link', { name: 'Revenir à la situation' }).click();
  await expect(page).toHaveURL(/tirage-couleur-max-flop/);
});

test('le mode défi ne montre aucune aide', async ({ page }) => {
  await page.goto('/#/jouer?spot=tirage-couleur-max-flop');
  await page.getByLabel(/^Défi/).check();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await expect(page.getByText('À vous de parler.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Voir un indice' })).toBeHidden();
  await page.getByRole('button', { name: 'Abandonner la main' }).click();
  await expect(page.getByRole('button', { name: 'Distribuer une main' })).toBeVisible();
});
