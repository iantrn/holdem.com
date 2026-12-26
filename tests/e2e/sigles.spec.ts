import { expect, test } from '@playwright/test';

test('toucher un sigle ouvre sa définition, au doigt comme au clavier', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/#/exercices/question/spot:utg-roi-sept-depareille');
  const box = page.locator('.definition');
  await expect(box).toBeHidden();

  // Sur la table, au doigt.
  await page.locator('.place-plaque').filter({ hasText: 'HJ' }).click();
  await expect(box).toContainText('Place deux sièges avant le bouton.');
  const { x, y, width, height } = (await box.boundingBox())!;
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x + width).toBeLessThanOrEqual(360);
  expect(y).toBeGreaterThanOrEqual(0);
  expect(y + height).toBeLessThanOrEqual(740);

  // Le déroulé garde ses phrases d'un seul tenant, sigles compris.
  await page.goto('/#/exercices/question/spot:btn-as-cinq-depareille');
  const folds = page.locator('.deroule li li').first();
  await expect(folds).toHaveText('UTG, HJ, CO se couchent');
  expect((await folds.boundingBox())!.height).toBeLessThan(40);
  await page.goto('/#/exercices/question/spot:utg-roi-sept-depareille');
  await page.locator('.place-plaque').filter({ hasText: 'HJ' }).click();
  await expect(box).toBeVisible();

  // Dans les données, au clavier ; Échap referme et rend la place au texte.
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  const mark = page.locator('.donnees').getByRole('button', { name: 'UTG' });
  await mark.focus();
  await page.keyboard.press('Enter');
  await expect(box).toContainText('Premier joueur à parler');
  await expect(box).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(mark).toBeFocused();

  // La définition mène à la leçon, et se referme en route.
  await page.keyboard.press('Enter');
  await box.getByRole('link', { name: 'Lire la leçon' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Les positions' })).toBeVisible();
  await expect(box).toBeHidden();
});
