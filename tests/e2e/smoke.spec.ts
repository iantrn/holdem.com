import { expect, test } from '@playwright/test';

test("l'application s'ouvre", async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
