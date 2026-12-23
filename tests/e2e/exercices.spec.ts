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
  await expect(page.locator('.recapitulatif li[data-verdict="mistake"]')).toHaveCount(3);
  await page.getByRole('button', { name: 'Refaire les erreurs' }).click();
  await expect(page.getByText('Question 1 sur 3')).toBeVisible();
});

test('le défi du jour ne change pas au rechargement', async ({ page }) => {
  await page.goto('/#/exercices/defi');
  const title = await page.locator('.question h2').textContent();
  await page.reload();
  await expect(page.locator('.question h2')).toHaveText(title!);
});

test('une séance s’arrête à 10 questions, montre le bilan et repose les seules erreurs', async ({
  page,
}) => {
  await page.goto('/#/exercices/entrainement');
  const missed: string[] = [];
  for (let i = 0; i < 10; i++) {
    await expect(page.getByText(`Question ${i + 1} sur 10`)).toBeVisible();
    const title = (await page.locator('.question h2').textContent())!;
    await page.locator('.choix button').last().click();
    if ((await page.locator('.correction').getAttribute('data-verdict')) === 'mistake')
      missed.push(title);
    const next = page.getByRole('button', {
      name: i === 9 ? 'Voir le bilan' : 'Question suivante',
    });
    await next.click();
  }
  await expect(page.getByRole('heading', { name: 'Séance terminée' })).toBeFocused();
  await expect(page.locator('.recapitulatif .liste > li')).toHaveCount(10);
  await expect(page.locator('.recapitulatif li[data-verdict="mistake"]')).toHaveCount(
    missed.length,
  );
  await expect(page.getByText(/bonnes? réponses? sur 10 questions/)).toBeVisible();
  // Dix fois le dernier choix sans une erreur : possible, mais une chance sur des milliers.
  expect(missed.length).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Refaire les erreurs' }).click();
  for (const [i, title] of missed.entries()) {
    await expect(page.getByText(`Question ${i + 1} sur ${missed.length}`)).toBeVisible();
    await expect(page.locator('.question h2')).toHaveText(title);
    await page.locator('.choix button').first().click();
    await expect(page.getByText('Question déjà vue : votre cote ne change pas.')).toBeVisible();
    await page.keyboard.press('Enter');
  }
  await expect(page.getByRole('heading', { name: 'Erreurs refaites' })).toBeVisible();
  await page.goto('/#/exercices');
  // Refaire tout de suite ne retire rien de la révision du lendemain.
  await expect(
    page.getByText(new RegExp(`^${missed.length} questions? prévues? plus tard$`)),
  ).toBeVisible();
});

test('arrêter une séance avant la fin donne le bilan', async ({ page }) => {
  await page.goto('/#/exercices/entrainement');
  await page.locator('.choix button').first().click();
  await page.getByRole('button', { name: 'Terminer la séance' }).click();
  await expect(page.locator('.recapitulatif .liste > li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Nouvelle séance' }).click();
  await expect(page.getByText('Question 1 sur 10')).toBeVisible();
});

test('la meilleure main possible se choisit comme type et explique chaque choix', async ({
  page,
}) => {
  await page.goto('/#/exercices');
  await page.getByLabel('Meilleure main', { exact: true }).check();
  await page.getByRole('button', { name: 'Commencer la série' }).click();
  await expect(page.getByRole('heading', { name: 'La meilleure main possible' })).toBeVisible();
  await expect(page.locator('.choix button')).toHaveCount(4);
  await page.locator('.choix button').first().click();
  const correction = page.locator('.correction');
  await expect(correction).toContainText(/combinaisons de deux cartes/);
  await expect(correction).toContainText('Exact');
  // Dans le bilan, le tableau dit de quelle question il s'agit.
  await page.getByRole('button', { name: 'Terminer la séance' }).click();
  await expect(page.locator('.recapitulatif .liste > li').getByRole('img').first()).toBeVisible();
  await page.goto('/#/statistiques');
  await expect(page.getByRole('rowheader', { name: 'Meilleure main' })).toBeVisible();
});
