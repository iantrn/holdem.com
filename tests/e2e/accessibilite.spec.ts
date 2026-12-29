import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const ROUTES = [
  '/',
  '/menu',
  '/apprendre',
  '/apprendre/glossaire',
  '/apprendre/cote-du-pot',
  '/apprendre/cote-du-pot/quiz',
  '/exercices',
  '/exercices/question/spot:tirage-couleur-max-flop',
  '/exercices/rush',
  '/jouer',
  '/jouer?spot=tirage-couleur-max-flop',
  '/analyser',
  '/analyser/saisir',
  '/analyser/importer',
  '/analyser/exemple/pot-a-trois',
  '/etudier',
  '/etudier/chartes',
  '/etudier/chartes/bb-face-co/memoire',
  '/etudier/ranges',
  '/etudier/ranges?format=spin&joueurs=3&tapis=25&ligne=f&vue=ev',
  '/etudier/ranges/mes-ranges',
  '/etudier/equite',
  '/etudier/resoudre',
  '/etudier/preflop',
  '/etudier/solveur',
  '/etudier/table',
  '/etudier/cotes',
  '/etudier/combinaisons',
  '/etudier/tapis-courts',
  '/bibliotheque/notes/nouvelle',
  '/puzzles',
  '/puzzles/serie',
  '/puzzles/jour',
  '/puzzles/theme',
  '/puzzles/bilan',
  '/statistiques',
  '/parametres',
];

async function check(page: Page, name: string) {
  // axe embarque sa propre copie des types de Playwright, d'où la conversion.
  const { violations } = await new AxeBuilder({ page: page as never })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(
    violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
    name,
  ).toEqual([]);
}

test.describe('appareil en clair', () => {
  test.use({ colorScheme: 'light' });
  test('le thème est sombre tant que rien n’est réglé', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
});

for (const colorScheme of ['light', 'dark'] as const)
  test.describe(`axe, thème ${colorScheme}`, () => {
    test.use({ colorScheme, contextOptions: { reducedMotion: 'reduce' } });
    // Le thème suit l'appareil seulement si on le demande : les deux palettes sont ainsi contrôlées.
    test.beforeEach(async ({ page }) => {
      await page.goto('/#/parametres');
      const automatic = page
        .getByRole('group', { name: 'Thème' })
        .getByRole('radio', { name: 'Comme l’appareil' });
      await automatic.click();
      await expect(automatic).toBeChecked();
      await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
    });
    for (const route of ROUTES)
      test(route, async ({ page }) => {
        await page.goto('/#' + route);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
        await expect(page.locator('.chargement')).toHaveCount(0);
        // Le bouton s'active une fois la mémoire estimée ; pendant ce fondu, ses couleurs ne sont pas les siennes.
        if (route === '/etudier/solveur') {
          const solve = page.getByRole('button', { name: 'Résoudre' });
          await expect(solve).toBeEnabled();
          await solve.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
        }
        await check(page, route);
      });
    test('une correction et une table de jeu', async ({ page }) => {
      await page.goto('/#/exercices/question/spot:tirage-couleur-max-flop');
      await page.locator('.choix button').first().click();
      await expect(page.locator('.correction')).toBeVisible();
      await check(page, 'correction');
      await page.goto('/#/jouer?spot=tirage-couleur-max-flop');
      await page.getByRole('button', { name: 'Commencer' }).click();
      await page.getByRole('button', { name: 'Voir un indice' }).click();
      await expect(page.locator('.conseil')).toBeVisible();
      await check(page, 'table');
      // Les volets aussi, une fois ouverts.
      for (const panel of await page.locator('.conseil > .volet > summary').all())
        await panel.click();
      await check(page, 'table, volets ouverts');
      await page.goto('/#/puzzles/revoir/bluff-catch/3');
      await page.locator('.choix button').first().click();
      await expect(page.locator('.puzzle-correction')).toBeVisible();
      await check(page, 'correction d’un puzzle');
      for (const panel of await page.locator('.puzzle-correction > .volet > summary').all())
        await panel.click();
      await check(page, 'correction d’un puzzle, volets ouverts');
    });
    test('un bilan de séance, un bilan de main et une copie de charte', async ({ page }) => {
      await page.goto('/#/exercices/entrainement');
      for (let i = 0; i < 3; i++) {
        await page.locator('.choix button:enabled').last().click();
        if (i < 2) await page.getByRole('button', { name: 'Question suivante' }).click();
      }
      await page.getByRole('button', { name: 'Terminer la séance' }).click();
      await expect(page.locator('.recapitulatif .liste > li')).toHaveCount(3);
      await check(page, 'bilan de séance');
      await page.goto('/#/jouer?spot=tirage-couleur-max-flop');
      await page.getByRole('button', { name: 'Commencer' }).click();
      await page.getByRole('button', { name: /Se coucher/ }).click();
      await expect(page.locator('.bilan > li')).toHaveCount(1);
      await check(page, 'bilan de main');
      for (const row of await page.locator('.jeu summary').all()) await row.click();
      await check(page, 'bilan de main, volets ouverts');
      await page.goto('/#/etudier/chartes/bb-face-co/memoire');
      for (const i of [0, 1, 100]) await page.locator(`[data-case="${i}"]`).click();
      await page.getByRole('radio', { name: 'Suivre' }).check();
      await page.locator('[data-case="2"]').click();
      await page.getByRole('button', { name: 'Vérifier' }).click();
      await expect(page.getByRole('heading', { name: /^Recouvrement/ })).toBeVisible();
      await check(page, 'copie de charte');
    });
    test('une solution du solveur', async ({ page }) => {
      await page.goto(
        '/#/etudier/solveur?tableau=Qs+Jh+2h+8d+3c&hors=AA,+54o&en=KK,+QJs&pot=10&tapis=30',
      );
      await page.getByRole('button', { name: 'Résoudre' }).click();
      await page.getByRole('button', { name: 'AA' }).click();
      await expect(page.getByRole('region', { name: 'Combinaisons' })).toBeVisible();
      await check(page, 'solution');
    });
  });

/** Avance avec Tab jusqu'à l'élément voulu, comme une personne sans souris. */
async function tabTo(page: Page, name: RegExp, max = 60) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const text = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement | null;
      const label = e instanceof HTMLInputElement ? e.labels?.[0]?.textContent : null;
      return (e?.getAttribute('aria-label') ?? label ?? e?.textContent ?? '').trim();
    });
    if (name.test(text.replace(/\s/g, ' '))) return;
  }
  throw new Error(`Inaccessible au clavier : ${name}`);
}

test('parcours complet au clavier seul', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // Lien d'évitement, puis séance du jour, jusqu'à une première réponse.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Aller au contenu' })).toBeFocused();
  await page.keyboard.press('Enter');
  await tabTo(page, /^Commencer la séance/);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Étape 1 sur 6')).toBeVisible();
  await tabTo(page, /^Passer aux questions/);
  await page.keyboard.press('Enter');
  await expect(page.locator('.choix')).toBeVisible();
  await page.keyboard.press('1');
  await expect(page.locator('.correction h3')).toBeFocused();

  // Une main contre des bots.
  await page.evaluate(() => document.getElementById('contenu')?.focus());
  await page.goto('/#/jouer');
  await expect(page.getByRole('heading', { level: 1, name: 'Jouer' })).toBeFocused();
  await tabTo(page, /^Régler la table/);
  await page.keyboard.press('Enter');
  await tabTo(page, /^Adversaires rapides/);
  await page.keyboard.press('Space');
  await tabTo(page, /^Distribuer une main/);
  await page.keyboard.press('Enter');
  const outcome = page.locator('.resultat');
  const mine = page.getByText('À vous de parler.');
  for (let i = 0; i < 30; i++) {
    await expect(outcome.or(mine)).toBeVisible({ timeout: 15_000 });
    if (await outcome.isVisible()) break;
    await page.keyboard.press('c');
    await page.waitForTimeout(150);
  }
  await expect(outcome).toBeVisible();
  await tabTo(page, /^Autres actions/);
  await page.keyboard.press('Enter');
  await tabTo(page, /^Enregistrer et relire/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Vos décisions' })).toBeVisible();
  // Le titre existe déjà sur l'écran d'avant : attendre aussi que la main soit chargée.
  await expect(page.getByRole('button', { name: /^Suivant/ })).toBeVisible();
  await tabTo(page, /^Suivant/);
  await page.keyboard.press('Enter');
  await expect(page.getByText(/^Étape 1 sur/)).toBeVisible();

  // Écrire une note, puis changer un réglage.
  await page.goto('/#/bibliotheque/notes/nouvelle');
  await expect(page.getByRole('heading', { level: 1, name: 'Nouvelle note' })).toBeFocused();
  await tabTo(page, /^Titre/);
  await page.keyboard.type('Clavier');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/notes\/[0-9a-f-]{36}$/);
  await page.goto('/#/parametres');
  await expect(page.getByRole('heading', { level: 1, name: 'Paramètres' })).toBeFocused();
  await tabTo(page, /^Sombre/);
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test.describe('hors ligne', () => {
  test.use({ serviceWorkers: 'allow' });
  test('l’application fonctionne sans réseau après une première visite', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.goto('/#/jouer?spot=tirage-couleur-max-flop');
    await page.getByRole('button', { name: 'Commencer' }).click();
    await expect(page.getByText('À vous de parler.')).toBeVisible();
  });
});
