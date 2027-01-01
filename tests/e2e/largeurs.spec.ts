import { expect, test, type Page } from '@playwright/test';

/** Largeurs où la mise en page bascule, en texte normal et en grand. */
const bigText = async (page: Page) => {
  await page.goto('/#/parametres');
  // La case ne se coche qu'une fois le réglage enregistré.
  await page.getByLabel('Grande', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-text', 'grand');
};
const visit = async (page: Page, width: number, path: string) => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(`/#/${path}`);
  await expect(page.locator('h1, h2').first()).toBeVisible();
};
/** Paires d'éléments visibles qui se couvrent de plus d'un pixel. */
const covered = (page: Page, a: string, b: string) =>
  page.evaluate(
    ([a, b]) => {
      const seen = (s: string) =>
        [...document.querySelectorAll(s)].filter((e) => e.getBoundingClientRect().width > 0);
      return seen(a).flatMap((x) =>
        seen(b)
          .filter((y) => {
            const p = x.getBoundingClientRect();
            const q = y.getBoundingClientRect();
            return (
              x !== y &&
              p.left < q.right - 1 &&
              q.left < p.right - 1 &&
              p.top < q.bottom - 1 &&
              q.top < p.bottom - 1
            );
          })
          .map((y) => `${x.textContent || x.className} × ${y.textContent || y.className}`),
      );
    },
    [a, b],
  );

for (const size of ['normal', 'grand'])
  test(`aucune rubrique n’est coupée dans la barre du haut, texte ${size}`, async ({ page }) => {
    if (size === 'grand') await bigText(page);
    for (const width of [961, 1000, 1023, 1025, 1100, 1153, 1200, 1247, 1249, 1280, 1440]) {
      await visit(page, width, 'jouer');
      const cut = await page.locator('.nav').evaluate((nav) => {
        const links = nav.querySelector('.nav-liens')!;
        const box = links.getBoundingClientRect();
        return [...links.querySelectorAll('a')]
          .filter((a) => {
            const r = a.getBoundingClientRect();
            return r.right > box.right + 1 || r.bottom > nav.getBoundingClientRect().bottom + 1;
          })
          .map((a) => a.textContent);
      });
      expect(cut, `${width} px`).toEqual([]);
      if (size === 'normal')
        expect(await page.locator('.nav').evaluate((e) => e.clientHeight)).toBeLessThan(60);
    }
  });

test('dans la colonne étroite du solveur, la plaque du bas laisse lire ses voisines', async ({
  page,
}) => {
  for (const width of [961, 1024, 1060])
    for (const path of ['joueurs=9', 'joueurs=8', 'joueurs=8&ligne=f+f+f+f+f+f']) {
      await page.goto('/#/etudier');
      await visit(page, width, `etudier/table?${path}`);
      await expect(page.locator('.table .place').first()).toBeVisible();
      expect(await covered(page, '.place-plaque', '.place-plaque'), `${path}, ${width} px`).toEqual(
        [],
      );
    }
});

test('à 7 ou 8 places sur un petit téléphone, votre plaque laisse lire ses voisines', async ({
  page,
}) => {
  for (const width of [360, 390])
    for (const [seed, seats] of [
      ['1', '8'],
      ['3', '8'],
      ['5', '7'],
    ]) {
      await page.goto('/#/etudier');
      await visit(page, width, `puzzles/revoir/ouverture/${seed}`);
      await expect(page.locator('.table')).toHaveAttribute('data-seats', seats);
      const where = `${seats} places, ${width} px`;
      expect(await covered(page, '.place-plaque', '.place-plaque'), where).toEqual([]);
      const out = await page.locator('.place-plaque').evaluateAll((all) =>
        all
          .filter((e) => {
            const { left, right } = e.getBoundingClientRect();
            return left < 0 || right > document.documentElement.clientWidth;
          })
          .map((e) => e.textContent),
      );
      expect(out, where).toEqual([]);
    }
});

test('à 9 places sur un petit téléphone, aucune inscription ne sort de l’écran', async ({
  page,
}) => {
  // Places du joueur différentes : chacune met un autre sigle au bord, dont « UTG+1 », le plus long.
  for (const path of ['sur-relance/3499677619', 'face-3-bet/1894565743', 'ouverture/3068634357']) {
    await page.goto('/#/etudier');
    await visit(page, 360, `puzzles/revoir/${path}`);
    await expect(page.locator('.table')).toHaveAttribute('data-seats', '9');
    expect(await covered(page, '.place-plaque', '.place-plaque'), path).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(360);
  }
});

test('en grand texte, rien ne couvre le tableau ni les chiffres des bots', async ({ page }) => {
  await bigText(page);
  for (const width of [961, 1000, 1040, 1119, 1121]) {
    for (const path of ['', 'exercices/question/spot:flop-tirages-rois-btn']) {
      await visit(page, width, path);
      await expect(page.locator('.table')).toBeVisible();
      expect(
        await covered(page, '.table-tableau .carte', '.place-plaque, .place-mise'),
        `${path}, ${width} px`,
      ).toEqual([]);
    }
    await visit(page, width, 'jouer');
    await expect(page.locator('.profils h3').first()).toBeVisible();
    const wide = await page
      .locator('.profils h3')
      .evaluateAll((all) =>
        all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
      );
    expect(wide, `${width} px`).toEqual([]);
  }
});

test('les deux volets des exercices ne se recouvrent pas', async ({ page }) => {
  for (const width of [360, 700, 900, 1100]) {
    await visit(page, width, 'exercices');
    await expect(page.locator('.volet')).toHaveCount(2);
    expect(await covered(page, '.volet', '.volet'), `${width} px`).toEqual([]);
    for (const summary of await page.locator('.volet > summary').all())
      expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
});

test('en grand texte, la donne face cachée tient sur un petit téléphone', async ({ page }) => {
  await bigText(page);
  for (const width of [320, 360])
    for (const path of ['exercices', 'exercices/rush', 'puzzles/serie', 'bibliotheque']) {
      await visit(page, width, path);
      await expect(page.locator('.donne-attente')).toBeVisible();
      const over = await page.evaluate(() => {
        const box = document.querySelector('.donne-attente')!.getBoundingClientRect();
        const last = document.querySelector('.donne-tableau')!.getBoundingClientRect();
        return Math.max(box.right - document.documentElement.clientWidth, last.right - box.right);
      });
      expect(over, `${path}, ${width} px`).toBeLessThanOrEqual(0);
    }
});

test('en grand texte sur un téléphone, les plaques d’une table ne se couvrent pas', async ({
  page,
}) => {
  await bigText(page);
  for (const width of [360, 390, 520])
    for (const path of [
      'analyser/saisir',
      'puzzles/revoir/ouverture/3',
      'etudier/table?joueurs=9',
    ]) {
      await page.goto('/#/etudier');
      await visit(page, width, path);
      await expect(page.locator('.table .place').first()).toBeVisible();
      expect(await covered(page, '.place-plaque', '.place-plaque'), `${path}, ${width} px`).toEqual(
        [],
      );
    }
});
