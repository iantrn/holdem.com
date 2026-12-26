import { expect, test, type Page } from '@playwright/test';

/** Range dans l'historique une main où tout le monde suit, puis dit parole, jusqu'à l'abattage. */
async function record(page: Page, seats: number) {
  await page.goto('/#/analyser');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.evaluate(async (n) => {
    const base = await new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open('holdem-solo');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(new Error('base fermée'));
    });
    const button = n === 2 ? 0 : n - 3;
    const others = ['AsAd', '6c6d', '5c5s', '4c4s', '2s2c'];
    const tx = base.transaction('hands', 'readwrite');
    tx.objectStore('hands').put({
      schema: 1,
      id: `essai-${n}`,
      createdAt: 1,
      source: 'manual',
      title: 'Essai',
      hero: 0,
      names: Array.from({ length: n }, (_, i) => (i ? `Joueur ${i}` : 'Vous')),
      setup: {
        button,
        smallBlind: 50,
        bigBlind: 100,
        stacks: Array(n).fill(10_000),
        holes: ['9hJc', ...others.slice(0, n - 1)],
        board: 'JhQhQc8h3d',
      },
      actions: [
        ...Array<object>(n - 1).fill({ type: 'call' }),
        ...Array<object>(1 + 3 * n).fill({ type: 'check' }),
      ],
      tags: [],
      notes: '',
    });
    await new Promise((ok) => (tx.oncomplete = ok));
    base.close();
  }, seats);
  await page.goto(`/#/analyser/main/essai-${seats}`);
  await expect(page.locator('.table')).toBeVisible();
}

const mine = (page: Page) => page.locator('.place-main');
/** Chaque élément de la table, sauf la ligne elle-même, avec sa place à l'écran. */
const layout = (page: Page) =>
  page.evaluate(() => [
    `page ${document.documentElement.scrollHeight}`,
    ...[...document.querySelectorAll('.table *, .commandes')]
      .filter((e) => !e.closest('.place-main, .table-tableau, .table-pot'))
      .map((e) => {
        const { x, y, width, height } = e.getBoundingClientRect();
        return [e.className.toString(), x, y, width, height].join(' ');
      }),
  ]);

for (const [width, height] of [
  [360, 740],
  [390, 844],
])
  for (const seats of [2, 6])
    test(`ma main en clair, rue par rue, à ${seats} joueurs, ${width} × ${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await record(page, seats);
      const next = page.getByRole('button', { name: 'Suivant' });
      const play = async (n: number) => {
        for (let i = 0; i < n; i++) await next.click();
      };

      await play(seats - 1);
      await expect(mine(page)).toHaveCount(0);
      await play(1);
      await expect(mine(page)).toHaveText('Votre main : Double paire, dames et valets');
      await play(seats);
      // Le plus long des libellés possibles : lu en entier, abrégé à l'écran s'il ne tient pas.
      await expect(mine(page)).toContainText(
        'Votre main : Double paire, dames et valets · tirages couleur et ventral',
      );
      await expect(mine(page).locator('[aria-hidden]')).toHaveCount(width < 390 ? 1 : 0);

      const hits = await page.evaluate(() => {
        const line = document.querySelector('.place-main')!;
        const a = line.getBoundingClientRect();
        const table = document.querySelector('.table')!.getBoundingClientRect();
        const cut = (b: DOMRect) =>
          a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        return [
          ...(a.left < table.left || a.right > table.right ? ['bord de la table'] : []),
          ...[
            ...document.querySelectorAll(
              '.place:not(.place-heros) > *, .place-heros .place-cartes, .place-mise, .table-pot, .commandes',
            ),
          ]
            .filter((e) => cut(e.getBoundingClientRect()))
            .map((e) => e.className),
        ];
      });
      expect(hits).toEqual([]);
      // La relecture, sous la table, allonge la page quand elle arrive.
      await expect(page.getByText('Relecture en cours…')).toBeHidden({ timeout: 20_000 });
      // La ligne est hors du flux : sans elle, rien ne change de place.
      const placed = await layout(page);
      await page.addStyleTag({ content: '.place-main { display: none }' });
      expect(await layout(page)).toEqual(placed);

      await play(seats);
      await expect(mine(page)).toHaveText('Votre main : Double paire, dames et valets');
      // À l'abattage, les mains adverses se voient, mais seule la mienne est décrite.
      await play(seats);
      await expect(page.locator('.place-montree')).toHaveCount(seats);
      await expect(mine(page)).toHaveCount(1);
    });
