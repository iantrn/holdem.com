import { expect, test } from '@playwright/test';

test('résoudre un exercice et lire pourquoi', async ({ page }) => {
  await page.goto('/#/exercices/question/spot:tirage-couleur-max-flop');
  await expect(
    page.getByRole('heading', { name: 'Tirage couleur face à une mise d’un demi-pot' }),
  ).toBeVisible();
  await expect(page.getByText('BTN mise 2,75 bb')).toBeVisible();
  await page.getByRole('button', { name: /Se coucher/ }).click();
  await expect(page.getByRole('heading', { name: 'À revoir' })).toBeFocused();
  await expect(page.getByText('Équité nécessaire pour suivre')).toBeVisible();
  await expect(page.getByText('25,0 %')).toBeVisible();
  await expect(page.getByText('exact pour cette range')).toBeVisible();
  await expect(page.getByRole('link', { name: 'La cote du pot' })).toBeVisible();
  // L'erreur est planifiée pour révision, et le reste après rechargement.
  await page.goto('/#/exercices');
  await expect(page.getByText('1 question prévue plus tard')).toBeVisible();
  await page.reload();
  await expect(page.getByText('1 question prévue plus tard')).toBeVisible();
});

test("enchaîner l'entraînement au clavier", async ({ page }) => {
  await page.goto('/#/exercices/entrainement');
  for (let i = 0; i < 4; i++) {
    await expect(page.locator('.choix button').first()).toBeEnabled();
    await page.keyboard.press('1');
    await expect(page.locator('.correction')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Question suivante' })).toBeEnabled();
    await page.keyboard.press('Enter');
    await expect(page.locator('.correction')).toBeHidden();
  }
  await expect(page.getByText(/sur 4 dans cette série/)).toBeVisible();
});

test('composer, enregistrer et lancer une série', async ({ page }) => {
  await page.goto('/#/exercices');
  await page.getByLabel('Cote du pot', { exact: true }).check();
  await page.getByLabel('Rivière').check();
  await expect(page.getByText(/Aucun exercice ne correspond/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Commencer la série' })).toBeDisabled();
  await page.getByLabel('Rivière').uncheck();
  await page.getByLabel('Nom de la série').fill('Mes cotes');
  await page.getByRole('button', { name: 'Enregistrer la série' }).click();
  await expect(page.getByRole('link', { name: 'Mes cotes' })).toBeVisible();
  await page.getByRole('link', { name: 'Mes cotes' }).click();
  await expect(page.getByText(/Quelle équité faut-il au minimum/)).toBeVisible();
});

test('le Rush compte les erreurs et garde le score', async ({ page }) => {
  await page.goto('/#/exercices/rush');
  await page.getByRole('button', { name: 'Démarrer le Rush' }).click();
  let mistakes = 0;
  for (let i = 0; i < 60 && mistakes < 3; i++) {
    await page.locator('.choix button').first().click();
    if ((await page.locator('.correction').getAttribute('data-verdict')) === 'mistake') mistakes++;
    await page.locator('.correction .bouton').click();
  }
  await expect(page.getByRole('heading', { name: 'Trois erreurs' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Vos derniers scores' })).toBeVisible();
});

test('le défi du jour ne change pas au rechargement', async ({ page }) => {
  await page.goto('/#/exercices/defi');
  const title = await page.locator('.question h2').textContent();
  await page.reload();
  await expect(page.locator('.question h2')).toHaveText(title!);
});
