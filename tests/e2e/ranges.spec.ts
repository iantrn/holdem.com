import { expect, test, type Page } from '@playwright/test';

const place = (query: string) => `/#/etudier/ranges?${query}`;
const SPIN = 'format=spin&joueurs=3&tapis=25';
const seats = (page: Page) => page.getByRole('list', { name: 'Ligne jouée' });
const actions = (page: Page) => page.getByRole('list', { name: 'Actions possibles' });

test('parcourir la bibliothèque sans rien peindre, et revenir en un geste', async ({ page }) => {
  await page.goto(place(SPIN));
  await expect(page.getByRole('heading', { name: 'BTN parle' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Stratégie par main' })).toBeVisible();
  // Chaque action montre la range du joueur suivant.
  await actions(page)
    .getByRole('button', { name: /^Relancer/ })
    .click();
  await expect(page.getByRole('heading', { name: 'SB parle' })).toBeVisible();
  await actions(page)
    .getByRole('button', { name: /^Se coucher/ })
    .click();
  await expect(page.getByRole('heading', { name: 'BB parle' })).toBeVisible();
  await expect(page.getByText(/^Pot de 3,6\sbb/)).toBeVisible();
  // Toucher une place ramène à sa décision ; le retour du navigateur défait ce geste.
  await seats(page).getByRole('button', { name: /^BTN/ }).click();
  await expect(page.getByRole('heading', { name: 'BTN parle' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'BB parle' })).toBeVisible();
  // L'adresse suffit à retrouver la décision.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'BB parle' })).toBeVisible();
});

test('ouvrir une position d’un geste, tout le monde couché avant elle', async ({ page }) => {
  await page.goto(place('format=mtt&joueurs=6&tapis=20'));
  await expect(page.getByRole('heading', { name: 'UTG parle' })).toBeVisible();
  await seats(page).getByRole('button', { name: /^BTN/ }).click();
  await expect(page.getByRole('heading', { name: 'BTN parle' })).toBeVisible();
  await expect(page).toHaveURL(/ligne=f\+f\+f/);
  await page.getByLabel('Joueurs').selectOption('9');
  await expect(page.getByRole('heading', { name: 'UTG parle' })).toBeVisible();
});

test('une main donne la fréquence et l’EV de chaque action', async ({ page }) => {
  await page.goto(place(SPIN));
  await page.getByRole('button', { name: /^AA\s:/ }).click();
  const hand = page.getByRole('region', { name: 'Main choisie' });
  await expect(hand).toContainText('6 combinaisons');
  await expect(hand.getByRole('row', { name: /^Se coucher 0\s% 0\sbb/ })).toBeVisible();
  await expect(hand.getByRole('row', { name: /^Relancer à 2,1\sbb \d+\s% \+\d/ })).toBeVisible();
  const shares = await actions(page).locator('strong').allInnerTexts();
  const sum = shares.reduce((s, x) => s + Number(x.replace(/[^\d,]/g, '').replace(',', '.')), 0);
  expect(Math.abs(sum - 100)).toBeLessThan(0.3);
  await page.getByRole('button', { name: 'EV', exact: true }).click();
  await expect(page.getByRole('button', { name: /^AA\s: EV \+/ })).toBeVisible();
  await page.getByRole('button', { name: 'Ranges', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Joueurs encore dans le coup' })).toContainText('BB');
});

test('case partagée lisible, avertissement dit une seule fois', async ({ page }) => {
  await page.goto(place('format=spin&joueurs=2&tapis=25'));
  const aa = page.getByRole('button', { name: /^AA\s: .+%, / });
  await expect(aa).toBeVisible();
  // Le nom traverse deux couleurs : un halo le garde lisible.
  await expect(aa).not.toHaveCSS('text-shadow', 'none');
  const doubt = page.getByRole('note');
  await expect(doubt).toContainText('Deux calculs indépendants');
  expect((await doubt.innerText()).split('Deux calculs indépendants')).toHaveLength(2);
});

test('copier une range, la modifier et la comparer à l’originale', async ({ page }) => {
  await page.goto(place(`${SPIN}&ligne=f`));
  await page.getByRole('button', { name: 'Copier', exact: true }).click();
  await expect(page).toHaveURL(/ranges\/[0-9a-f-]{36}$/);
  await expect(page.getByLabel('Nom')).toHaveValue(/^Spin à trois 25\sbb, SB/);
  await page.getByRole('button', { name: /^AA\s:/ }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Range enregistrée.')).toBeVisible();
  await page.reload();
  await page.getByLabel('Comparer avec').selectOption({ label: 'L’originale de la bibliothèque' });
  await expect(page.getByRole('img', { name: 'Grille de la range' })).toBeVisible();
  await expect(page.getByTitle(/^AA\s: Seulement l’autre$/)).toBeVisible();
  await page.getByRole('link', { name: 'Ouvrir la décision dans la bibliothèque' }).click();
  await expect(page.getByRole('heading', { name: 'SB parle' })).toBeVisible();
  await page.getByRole('link', { name: 'Mes ranges' }).click();
  await expect(page.getByRole('link', { name: /^Spin à trois 25/ })).toBeVisible();
});

test('continuer au flop avec les ranges de la ligne', async ({ page }) => {
  await page.goto(place(`${SPIN}&ligne=210+f+c`));
  await expect(page.getByText(/^Flop à 2 joueurs, pot de 4,7/)).toBeVisible();
  await page.getByLabel('Tableau').fill('Ks 7d 2c');
  await expect(page.getByRole('heading', { name: 'BB parle' })).toBeVisible();
  const reliability = page.getByRole('region', { name: 'Fiabilité' });
  await expect(reliability).toBeVisible({ timeout: 20_000 });
  await actions(page)
    .getByRole('button', { name: /^Parole/ })
    .click();
  await expect(page.getByRole('heading', { name: 'BTN parle' })).toBeVisible({ timeout: 20_000 });
  await expect(reliability).toBeVisible({ timeout: 20_000 });
});

test('une ligne résolue d’avance lit sa propre table, sans écart', async ({ page }) => {
  await page.goto(place('format=cash&joueurs=2&tapis=40&ligne=210+c&tableau=Ks+7d+2c'));
  const reliability = page.getByRole('region', { name: 'Fiabilité' });
  await expect(reliability).toContainText('Précalculé', { timeout: 20_000 });
  await reliability.getByText('Comment cette réponse est obtenue').click();
  await expect(reliability).toContainText('Flop à deux résolu d’avance');
  await expect(reliability).toContainText(/Écart avec le calcul\s*aucun/);
});
