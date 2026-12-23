import { expect, test, type Page } from '@playwright/test';

const RIVER = '/#/etudier/solveur?tableau=Qs+Jh+2h+8d+3c&hors=AA,+54o&en=KK&pot=10&tapis=10';

async function solve(page: Page) {
  await page.getByRole('button', { name: 'Résoudre' }).click();
  await expect(page.getByText(/^Écart à l’équilibre/)).toBeVisible({ timeout: 25_000 });
}

test('résoudre une rivière, lire une main et suivre une ligne', async ({ page }) => {
  await page.goto(RIVER);
  await page.getByLabel('Précision').selectOption('0.0025');
  await solve(page);
  await expect(page.getByRole('heading', { name: 'Hors de position parle' })).toBeVisible();
  // Mise de 75 % du pot : valeur, et bluffs dosés pour laisser l'adversaire indifférent.
  await page.getByRole('button', { name: /^AA/ }).click();
  const hands = page.getByRole('region', { name: 'Combinaisons' });
  await expect(hands.getByRole('row')).toHaveCount(7);
  await expect(hands.getByRole('row').nth(1)).toContainText(/(9\d|100)\s%/);
  await page.getByRole('button', { name: /^Miser 7,5 bb/ }).click();
  await expect(page.getByRole('heading', { name: 'En position parle' })).toBeVisible();
  // Suivi théorique : pot / (pot + mise) = 57 %.
  const call = await page.getByRole('button', { name: /^Suivre 7,5 bb/ }).innerText();
  expect(Number(/([\d,]+)\s%/.exec(call)![1].replace(',', '.'))).toBeCloseTo(57, -1);
  await page.getByRole('button', { name: /^Suivre 7,5 bb/ }).click();
  await expect(page.getByText('Abattage pour 25 bb.')).toBeVisible();
  await page.getByRole('button', { name: 'Revenir d’un pas' }).click();
  await page.getByRole('button', { name: /^Se coucher/ }).click();
  await expect(page.getByText('Hors de position remporte le pot.')).toBeVisible();

  // La solution survit à un aller-retour, et signale une question modifiée.
  await page.goto('/#/etudier');
  await page.getByRole('link', { name: 'Solveur' }).click();
  await expect(page.getByRole('heading', { name: 'Solution' })).toBeVisible();
  await expect(page.getByText('La question a changé depuis.')).toBeVisible();
});

test('résoudre un flop, puis choisir le turn et la rivière', async ({ page }) => {
  await page.goto(
    '/#/etudier/solveur?tableau=Qs+Jh+2h&hors=QTs,+JJ,+A5s&en=AA,+KQs,+T9s&pot=6&tapis=20',
  );
  await solve(page);
  await expect(page.getByText(/Hors de position a dit parole/)).toBeVisible();
  await page.getByRole('button', { name: /^Miser/ }).click();
  await page.getByRole('button', { name: /^Suivre/ }).click();
  await expect(page.getByRole('button', { name: 'dame de pique', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'trois de carreau', exact: true }).click();
  await expect(page.getByText(/^Turn, pot de/)).toBeVisible();
  await page.getByRole('button', { name: /^Parole/ }).click();
  await page.getByRole('button', { name: 'sept de trèfle', exact: true }).click();
  await expect(page.getByText(/^Rivière, pot de/)).toBeVisible();
  await page.getByRole('radio', { name: 'Range de l’adversaire' }).check();
  await expect(page.getByLabel('Range de l’adversaire').first()).toBeVisible();
  // Affiner reprend le calcul au lieu de le recommencer.
  await page.getByRole('button', { name: 'Affiner le calcul' }).click();
  await expect(page.getByText(/^Écart à l’équilibre/)).toBeVisible({ timeout: 25_000 });
});

test('arrêter un long calcul et lire ce qui est prêt', async ({ page }) => {
  await page.goto('/#/etudier/solveur?hors=22%2B,+A2s%2B&en=22%2B,+A2s%2B');
  await page.getByLabel('Précision').selectOption('0.0025');
  await page.getByRole('button', { name: 'Résoudre' }).click();
  await page.getByRole('button', { name: 'Arrêter et lire' }).click();
  await expect(page.getByRole('heading', { name: 'Solution' })).toBeVisible({ timeout: 25_000 });
});

test('refuser les questions impossibles ou trop lourdes, avec la marche à suivre', async ({
  page,
}) => {
  await page.goto('/#/etudier/solveur?hors=AhKh&en=AhKd');
  await expect(page.getByText('Ces deux ranges ne peuvent pas exister ensemble.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Résoudre' })).toBeDisabled();
  await page.getByLabel('Tableau').fill('Qs Jh');
  await expect(page.getByText('Indiquez un tableau de 3, 4 ou 5 cartes.')).toBeVisible();

  await page.goto('/#/etudier/equite');
  await page.goto('/#/etudier/solveur?hors=random&en=random');
  await page.getByText('Voir et modifier les tailles').click();
  for (const field of await page.getByLabel('Mises', { exact: true }).all())
    await field.fill('33 75 150');
  await expect(page.getByText(/Retirez des tailles/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Résoudre' })).toBeDisabled();
});

test('passer d’une main relue au solveur', async ({ page }) => {
  await page.goto('/#/analyser/exemple/valeur-trois-rues');
  await page.getByRole('link', { name: 'Étudier ce flop au solveur' }).click();
  await expect(page.getByRole('heading', { name: 'Solveur', level: 1 })).toBeVisible();
  await expect(page.getByText(/^Mémoire nécessaire/)).toBeVisible();
});
