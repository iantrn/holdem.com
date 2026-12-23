import { expect, test } from '@playwright/test';

test('équité exacte puis estimée, avec méthode et marge', async ({ page }) => {
  await page.goto('/#/etudier/equite');
  await page.getByLabel('Joueur 1', { exact: true }).fill('AhKh');
  await page.getByLabel('Joueur 2', { exact: true }).fill('QsQd');
  await page.getByLabel('Tableau').fill('Jh 7h 2c');
  await page.getByRole('button', { name: 'Calculer' }).click();
  await expect(page.getByText(/Exact\s: 990 situations/)).toBeVisible();
  const exact = await page.locator('.tableau-donnees td strong').first().innerText();

  await page.getByLabel('Précision').selectOption('rapide');
  await expect(page.locator('.tableau-donnees')).toBeHidden();
  await page.getByRole('button', { name: 'Calculer' }).click();
  await expect(page.getByText(/Estimation\s: 50.000 tirages/)).toBeVisible();
  const estimate = await page.locator('.tableau-donnees td strong').first().innerText();
  const value = (s: string) => Number(s.replace(/[^\d,]/g, '').replace(',', '.'));
  expect(Math.abs(value(estimate) - value(exact))).toBeLessThan(1.2);
});

test('créer une range au clavier et à la souris, l’enregistrer, la comparer', async ({ page }) => {
  await page.goto('/#/etudier/ranges/nouvelle');
  await page.getByRole('button', { name: /^AA :/ }).click();
  await page.getByRole('button', { name: /^AA :/ }).press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Notation')).toHaveValue('AA, AKs');
  await page.getByLabel('Nom').fill('Premium');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page).toHaveURL(/ranges\/[0-9a-f-]{36}$/);
  await page.reload();
  await expect(page.getByLabel('Notation')).toHaveValue('AA, AKs');
  await page.getByLabel('Comparer avec').selectOption({ label: 'Ouvrir depuis UTG' });
  await expect(page.getByText(/Recouvrement/)).toBeVisible();
  await page.goto('/#/etudier/ranges');
  await expect(page.getByRole('link', { name: 'Premium' })).toBeVisible();
});

test('la cote du pot et les cartes utiles se mettent à jour', async ({ page }) => {
  await page.goto('/#/etudier/cotes');
  await page.getByLabel('Mise adverse, en bb').fill('10');
  await expect(page.getByText('33,3 %').first()).toBeVisible();
  await expect(page.getByText(/30,0\s% nécessaires/)).toBeVisible();
  await page.getByLabel('Mise adverse, en bb').fill('abc');
  await expect(page.getByText('Un nombre positif')).toBeVisible();
});

test('la charte s’explore case par case et se copie', async ({ page }) => {
  await page.goto('/#/etudier/chartes');
  await page.getByLabel('Situation').selectOption({ label: 'Ouvrir depuis BTN' });
  await expect(page).toHaveURL(/ouverture-btn/);
  await page.getByRole('button', { name: /^72o/ }).click();
  await expect(page.getByText('72o : se coucher. 12 combinaisons.')).toBeVisible();
  await page.getByRole('link', { name: 'Modifier une copie' }).click();
  await expect(page.getByLabel('Nom')).toHaveValue('Ouvrir depuis BTN');
});
