import { expect, test, type Page } from '@playwright/test';

/** Bonnes réponses du quiz de la première leçon, vérifiées par la correction affichée. */
async function answerQuiz(page: Page) {
  const checks = page.locator('.controle');
  const count = await checks.count();
  for (let i = 0; i < count; i++) {
    await checks.nth(i).locator('.choix button').first().click();
    await expect(checks.nth(i).locator('.controle-retour')).toBeVisible();
  }
}

test('finir une leçon, recharger, la progression est conservée', async ({ page }) => {
  await page.goto('/#/apprendre');
  await page.getByRole('link', { name: 'Commencer la leçon' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Le déroulement d’une main');
  await page.getByRole('link', { name: /^Suite|Passer au quiz/ }).click();
  await page.goto('/#/apprendre/deroulement-d-une-main/quiz');
  // Lire les bonnes réponses dans la correction d'un premier essai, puis recommencer.
  await answerQuiz(page);
  const good = await page
    .locator('.controle')
    .evaluateAll((list) =>
      list.map((c) =>
        [...c.querySelectorAll('.choix li')].findIndex(
          (li) => li.getAttribute('data-verdict') === 'best',
        ),
      ),
    );
  await page.getByRole('button', { name: 'Refaire le quiz' }).click();
  for (const [i, answer] of good.entries())
    await page.locator('.controle').nth(i).locator('.choix button').nth(answer).click();
  await expect(page.getByRole('heading', { name: /^Leçon terminée/ })).toBeVisible();

  await page.goto('/#/apprendre');
  await page.reload();
  await expect(page.getByText('1 leçon terminée sur 25')).toBeVisible();
  await expect(
    page.locator('.lecons li', { hasText: 'Le déroulement d’une main' }).getByText('Terminée'),
  ).toBeVisible();
});

test('reprendre une leçon là où on l’a laissée', async ({ page }) => {
  await page.goto('/#/apprendre/cote-du-pot');
  await page.goto('/#/apprendre/equite/2');
  await expect(page.getByRole('heading', { level: 2 })).toBeVisible();
  await page.goto('/#/apprendre');
  await expect(page.getByRole('link', { name: 'Reprendre la leçon' })).toBeVisible();
  await page.reload();
  await page.getByRole('link', { name: 'Reprendre la leçon' }).click();
  await expect(page).toHaveURL(/apprendre\/equite\/2$/);
});

test('chercher une leçon, un terme, et poser un signet', async ({ page }) => {
  await page.goto('/#/apprendre/bluffer');
  await page.getByRole('button', { name: 'Ajouter un signet' }).click();
  await expect(page.getByRole('button', { name: 'Retirer le signet' })).toBeVisible();
  await page.goto('/#/apprendre');
  await page.getByLabel('Signets seulement').check();
  await expect(page.locator('.lecons li')).toHaveCount(1);
  await page.getByLabel('Signets seulement').uncheck();
  await page.getByLabel('Rechercher une leçon').fill('equite');
  await expect(page.locator('.lecons a', { hasText: 'L’équité' })).toBeVisible();
  await page.goto('/#/apprendre/glossaire');
  await page.getByRole('searchbox').fill('fold equity');
  await expect(page.getByText('Équité de fold')).toBeVisible();
});
