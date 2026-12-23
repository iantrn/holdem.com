import { expect, test } from '@playwright/test';

const ROUTES = [
  '/',
  '/exercices',
  '/exercices/entrainement',
  '/exercices/question/spot:tirage-couleur-max-flop',
  '/menu',
];

for (const route of ROUTES)
  test(`${route} tient dans la largeur d'un téléphone`, async ({ page }) => {
    await page.goto('/#' + route);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
