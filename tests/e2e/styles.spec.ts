import { expect, test } from '@playwright/test';

/**
 * Les autres écrans se chargent en arrière-plan, avec leurs feuilles de style. Aucune ne doit déplacer
 * l'écran ouvert : un bouton qui bouge pendant l'appui perd le clic.
 */
const SIZES = [
  { width: 1280, height: 800 },
  { width: 834, height: 1194 },
  { width: 393, height: 780 },
];
for (const route of [
  '',
  'apprendre',
  'exercices',
  'exercices/fil',
  'jouer',
  'jouer/duel',
  'analyser',
  'analyser/saisir',
  'etudier',
  'etudier/resoudre',
  'etudier/solveur',
  'etudier/table',
  'puzzles',
  'puzzles/serie',
  'puzzles/faiblesses',
  'puzzles/bilan',
  'bibliotheque',
  'statistiques',
  'parametres',
])
  for (const size of SIZES)
    test(`les styles des autres écrans ne bougent rien : /${route}, ${size.width} px`, async ({
      page,
      request,
    }) => {
      await page.setViewportSize(size);
      // Le préchargement attend 500 ms : on le retient, puis on ajoute les feuilles d'un coup.
      await page.addInitScript(() => {
        const wait = window.setTimeout.bind(window);
        window.setTimeout = ((f: () => void, ms?: number) =>
          ms === 500 ? 0 : wait(f, ms)) as never;
      });
      await page.goto(`/#/${route}`);
      await expect(page.locator('main h1').first()).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('.chargement')).toHaveCount(0, { timeout: 20_000 });
      await page.evaluate(() => document.fonts.ready);
      // L'écran a fini de se remplir quand son contenu n'a pas changé depuis une seconde.
      const main = page.locator('main');
      let last = '';
      await expect(async () => {
        const html = await main.innerHTML();
        const same = html === last;
        last = html;
        expect(same).toBe(true);
      }).toPass({ intervals: [1000], timeout: 20_000 });
      const list = await (await request.get('/sw.js')).text();
      const sheets = [...new Set(list.match(/assets\/[\w.-]+\.css/g))];
      expect(sheets.length).toBeGreaterThan(8);
      const moved = await page.evaluate(async (urls) => {
        const boxes = () =>
          [...document.querySelectorAll('main *')].map((e) => {
            const { x, y, width, height } = e.getBoundingClientRect();
            return { e, at: [x, y, width, height].map(Math.round).join() };
          });
        const known = [...document.styleSheets].map((s) => s.href ?? '');
        const before = boxes();
        await Promise.all(
          urls
            .filter((u) => !known.some((k) => k.endsWith(u)))
            .map(
              (u) =>
                new Promise((done) => {
                  const link = Object.assign(document.createElement('link'), {
                    rel: 'stylesheet',
                    href: `./${u}`,
                    onload: done,
                  });
                  document.head.append(link);
                }),
            ),
        );
        const after = new Map(boxes().map((x) => [x.e, x.at]));
        return before
          .filter((x) => x.e.isConnected && after.get(x.e) !== x.at)
          .map((x) => `${x.e.tagName}.${x.e.className} ${x.at} → ${after.get(x.e)}`)
          .slice(0, 8);
      }, sheets);
      expect(moved).toEqual([]);
    });
