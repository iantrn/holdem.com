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
  // La liste a son onglet, à côté de la bibliothèque calculée.
  await page.goto('/#/etudier/ranges');
  await page.getByRole('link', { name: 'Mes ranges' }).click();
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

test('reconstituer une charte de mémoire, à la souris puis au clavier', async ({ page }) => {
  await page.goto('/#/etudier/chartes/bb-face-co');
  await page.getByRole('link', { name: 'Reconstituer de mémoire' }).click();
  const grid = page.locator('.grille');
  const cell = (name: string) => grid.getByRole('button', { name: new RegExp(`^${name}\\s`) });
  await expect(page.getByRole('button', { name: 'Vérifier' })).toBeDisabled();
  // Un trait : AA, AKs et AQs en sur-relance.
  await cell('AA').hover();
  await page.mouse.down();
  await cell('AKs').hover();
  await cell('AQs').hover();
  await page.mouse.up();
  await expect(page.getByText('3 cases peintes sur 169')).toBeVisible();
  // L'autre pinceau change l'action d'une case déjà peinte, il ne l'efface pas.
  await page.getByRole('radio', { name: 'Suivre' }).check();
  await cell('AQs').click();
  await cell('72o').click();
  await expect(cell('AQs')).toHaveAccessibleName(/Suivre/);
  await expect(page.getByText('4 cases peintes sur 169')).toBeVisible();
  // Clavier : la case au-dessus de 72o, soit 73o.
  await cell('72o').press('ArrowUp');
  await page.keyboard.press('Space');
  await expect(page.getByText('5 cases peintes sur 169')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.getByText('4 cases peintes sur 169')).toBeVisible();

  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('heading', { name: /^Recouvrement/ })).toBeFocused();
  await expect(page.locator('.donnees')).toContainText('Justes10');
  await expect(page.locator('.donnees')).toContainText('En trop12');
  await expect(page.locator('.donnees')).toContainText('Mauvaise action4');
  await cell('AQs').click();
  await expect(
    page.getByText('AQs : la charte dit « sur-relancer », vous avez peint « suivre ».'),
  ).toBeVisible();
  await expect(page.getByText(/La charte, elle, est heuristique/)).toBeVisible();

  // Reprendre sa copie en connaissant la correction n'améliore pas le score gardé.
  const best = page.getByText(/^Meilleure copie/);
  const score = (await best.textContent())!;
  await page.getByRole('button', { name: 'Corriger ma copie' }).click();
  await expect(page.getByText(/son score n’est pas gardé/)).toBeVisible();
  await cell('KK').click();
  await page.getByRole('radio', { name: 'Sur-relancer' }).check();
  for (const name of ['KK', 'QQ', 'JJ', 'AKo', 'AQs']) await cell(name).click();
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.locator('.donnees')).not.toContainText('Justes10');
  await expect(best).toHaveText(score);

  await page.getByRole('link', { name: 'Voir la charte' }).click();
  await page.reload();
  await expect(page.getByText(/Meilleure copie de mémoire/)).toBeVisible();
});
