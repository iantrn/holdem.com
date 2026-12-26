import { expect, test, type Page } from '@playwright/test';

/**
 * Au doigt : cibles d'au moins 44 px, choix visibles sans défiler, rien au survol. Tourne aux formats iPad et
 * téléphone, voir `playwright.config.ts`.
 */
const choices = (page: Page) => page.locator('.choix button');

/** Cibles visibles plus petites que 44 px. Un lien dans une phrase suit la taille du texte. */
const small = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('a[href], button, select, summary, input')]
      .filter((e) => e.checkVisibility() && !e.closest('p, .evitement'))
      .map((e) => {
        // Une case se touche par tout son libellé, un lien de liste par toute sa ligne.
        const zone = e.matches('input') ? 'label' : e.matches('.lien-ligne') ? 'li' : '*';
        const target = e.closest(zone) ?? e;
        const { width, height } = target.getBoundingClientRect();
        return { what: `${e.tagName} ${e.textContent || e.ariaLabel}`, width, height };
      })
      .filter((r) => r.width > 0 && (r.width < 43.5 || r.height < 43.5))
      .map((r) => `${r.what} : ${Math.round(r.width)} × ${Math.round(r.height)}`),
  );
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('au doigt, les choix d’un puzzle tiennent à l’écran et les cibles font 44 px', async ({
  page,
}) => {
  test.slow();
  for (const theme of ['ouverture', 'barrel', 'taille']) {
    await page.goto(`/#/puzzles/theme/${theme}`);
    await expect(choices(page).first()).toBeVisible({ timeout: 30_000 });
    expect(await small(page)).toEqual([]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expect(choices(page).last()).toBeInViewport({ ratio: 1 });
    await choices(page).first().tap();
    await expect(page.locator('.puzzle-correction')).toBeVisible();
    // Le résultat et son bouton tiennent à l'écran, puis tout ce que les volets ouvrent.
    await expect(page.locator('#puzzle-verdict')).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('Suite du coup en calcul…')).toBeHidden({ timeout: 20_000 });
    await expect(page.locator('.suite button').first()).toBeInViewport({ ratio: 1 });
    expect(await small(page)).toEqual([]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    for (const panel of await page.locator('.puzzle-correction > .volet > summary').all())
      await panel.tap();
    expect(await small(page)).toEqual([]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  }
});

for (const path of ['puzzles/faiblesses', 'puzzles/bilan', 'jouer'])
  test(`au doigt, les cibles de ${path} font 44 px`, async ({ page }) => {
    await page.goto(`/#/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(800);
    expect(await small(page)).toEqual([]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    // Les onglets défilent plutôt que de se chevaucher.
    const packed = await page
      .locator('.puzzle-onglets a')
      .evaluateAll((all) =>
        all.filter((a) => a.scrollWidth > a.clientWidth).map((a) => a.textContent),
      );
    expect(packed).toEqual([]);
  });

test('au doigt, une main contre le solveur se joue et se relit', async ({ page }) => {
  test.slow();
  await page.goto('/#/jouer');
  await page.getByText('Régler la table').tap();
  await page.getByRole('combobox', { name: 'Adversaires' }).selectOption('0');
  expect(await small(page)).toEqual([]);
  await page.getByRole('button', { name: 'Distribuer une main' }).tap();
  const mine = page.getByText('À vous de parler.');
  const after = page.getByRole('group', { name: 'Après la main' });
  for (let turn = 0; turn < 20; turn++) {
    await expect(mine.or(after).first()).toBeVisible({ timeout: 30_000 });
    expect(await small(page)).toEqual([]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    if (await after.isVisible()) break;
    const go = page.locator('.jeu-table').getByRole('button', { name: /Parole|Suivre/ });
    await expect(go.first()).toBeInViewport({ ratio: 1 });
    await go.first().tap();
    await page.waitForTimeout(400);
  }
  await expect(page.getByText('Relecture en cours…')).toBeHidden({ timeout: 60_000 });
  await expect(page.getByRole('heading', { name: 'Vos décisions' })).toBeVisible();
  expect(await small(page)).toEqual([]);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
