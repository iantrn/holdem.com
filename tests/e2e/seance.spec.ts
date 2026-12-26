import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 360, height: 740 } });

const start = (page: Page) => page.getByRole('link', { name: 'Commencer la séance' });
const at = (page: Page, i: number, n: number) => page.getByText(`Étape ${i} sur ${n}`);
const go = (page: Page) => page.getByRole('button', { name: /^(Étape suivante|Voir le bilan)$/ });

/** Répond à l'étape affichée, exercice ou puzzle, sans suivre la main au-delà. */
async function answer(page: Page) {
  await expect(page.locator('.choix button').first()).toBeVisible({ timeout: 30_000 });
  const puzzle = await page.locator('[data-puzzle]').count();
  await page.locator('.choix button').first().click();
  if (!puzzle) return expect(go(page)).toBeEnabled();
  await expect(page.locator('#puzzle-verdict')).toBeFocused();
  await expect(page.getByText('Suite du coup en calcul…')).toBeHidden({ timeout: 20_000 });
  if (await page.getByRole('button', { name: 'Continuer la main' }).isVisible())
    await page.locator('.puzzle-correction .volet summary', { hasText: 'Détails' }).click();
}

test('première visite : leçon, cinq questions, reprise le même jour, bilan', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('1 leçon, 5 questions')).toBeVisible();
  const button = (await start(page).boundingBox())!;
  expect(button.y + button.height).toBeLessThan(400);
  await start(page).click();
  await expect(at(page, 1, 6)).toBeVisible();
  await page.getByRole('button', { name: 'Passer aux questions' }).click();
  for (let i = 2; i <= 3; i++) {
    await expect(at(page, i, 6)).toBeVisible();
    await answer(page);
    await go(page).click();
  }
  // Quitter puis revenir reprend au même endroit, avec la même question.
  await expect(at(page, 4, 6)).toBeVisible();
  const shown = await page.locator('article.question').innerText();
  await page.goto('/');
  await page.getByRole('link', { name: 'Reprendre à l’étape 4 sur 6' }).click();
  await expect(at(page, 4, 6)).toBeVisible();
  expect(await page.locator('article.question').innerText()).toBe(shown);
  for (let i = 4; i <= 6; i++) {
    await expect(at(page, i, 6)).toBeVisible();
    await answer(page);
    await go(page).click();
  }
  await expect(page.getByRole('heading', { name: 'Séance terminée' })).toBeFocused();
  await expect(page.getByText(/étapes? réussies? sur 5\./)).toBeVisible();
  await expect(page.locator('.recapitulatif .liste > li')).toHaveCount(6);
  const missed = await page.locator('.recapitulatif li[data-verdict="mistake"]').count();
  await expect(page.getByText(/^Revient le /)).toHaveCount(missed);
  await expect(page.getByText('À relire :')).toHaveCount(missed ? 1 : 0);
  await page.getByRole('link', { name: 'Revenir à l’accueil' }).click();
  await expect(page.getByText('Faite aujourd’hui. Une autre vous attend demain.')).toBeVisible();
});

test('la leçon de la séance y ramène une fois terminée', async ({ page }) => {
  await page.goto('/');
  await start(page).click();
  await page.getByRole('link', { name: 'Lire la leçon' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Le déroulement d’une main');
  await page.goto('/#/apprendre/deroulement-d-une-main/quiz');
  const checks = page.locator('.controle');
  await expect(checks.first()).toBeVisible();
  // Un premier essai montre les bonnes réponses, le second les donne.
  const count = await checks.count();
  for (let i = 0; i < count; i++) await checks.nth(i).locator('.choix button').first().click();
  const good = await checks.evaluateAll((list) =>
    list.map((c) =>
      [...c.querySelectorAll('.choix li')].findIndex(
        (li) => li.getAttribute('data-verdict') === 'best',
      ),
    ),
  );
  await page.getByRole('button', { name: 'Refaire le quiz' }).click();
  for (const [i, choice] of good.entries())
    await checks.nth(i).locator('.choix button').nth(choice).click();
  await page.getByRole('link', { name: 'Continuer la séance du jour' }).click();
  await expect(at(page, 2, 6)).toBeVisible();
});

test('après des puzzles, ni l’accueil ni les statistiques ne disent que rien n’est fait', async ({
  page,
}) => {
  test.slow();
  await page.goto('/#/puzzles');
  await page.getByRole('button', { name: 'Préflop', exact: true }).click();
  for (let i = 0; i < 3; i++) {
    await answer(page);
    const next = page.getByRole('button', { name: 'Puzzle suivant' });
    const before = await page.locator('[data-puzzle]').getAttribute('data-puzzle');
    await next.click();
    await expect(page.locator('[data-puzzle]')).not.toHaveAttribute('data-puzzle', before!);
  }
  await page.goto('/#/statistiques');
  await expect(page.locator('.bandeau')).toContainText(/Puzzles joués\s*3/);
  const row = page.getByRole('row', { name: /^Puzzles/ });
  await expect(row).toContainText(/\d sur \d, trop peu pour conclure/);
  await expect(row).toContainText(/± \d+ préflop/);
  await expect(page.getByText(/^Aucune réponse (sur|pour)/)).toHaveCount(0);
  await page.goto('/');
  await expect(page.getByText('Réussite sur vos 3 derniers puzzles')).toBeVisible();
  await expect(page.getByText(/^9 puzzles, 1 défi$/)).toBeVisible();

  // La séance entière, puzzles compris, en un seul parcours.
  await start(page).click();
  for (let i = 1; i <= 10; i++) {
    await expect(at(page, i, 10)).toBeVisible();
    await answer(page);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(360);
    await go(page).click();
  }
  await expect(page.getByRole('heading', { name: 'Séance terminée' })).toBeVisible();
  await expect(page.getByText(/étapes? réussies? sur 10\./)).toBeVisible();
});
