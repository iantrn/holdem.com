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
  await page.getByRole('link', { name: 'Résoudre une situation' }).click();
  await page.getByRole('link', { name: 'Au flop', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Solution' })).toBeVisible();
  await expect(page.getByText('La question a changé depuis.')).toBeVisible();
});

test('résoudre un flop, puis choisir le turn et la rivière', async ({ page }) => {
  await page.goto(
    '/#/etudier/solveur?tableau=Qs+Jh+2h&hors=QTs,+JJ,+A5s&en=AA,+KQs,+T9s&pot=6&tapis=20',
  );
  await page.getByLabel('Précision').selectOption('0.005');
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
  await page.getByLabel('Précision').selectOption('0.005');
  await page.getByText('Tailles, prélèvement et règles de mise').click();
  for (const field of await page.getByLabel('Mises', { exact: true }).all())
    await field.fill('33 75 150');
  await expect(page.getByText(/Retirez des tailles/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Résoudre' })).toBeDisabled();
});

test('passer d’une main relue au solveur', async ({ page }) => {
  await page.goto('/#/analyser/exemple/valeur-trois-rues');
  await page.getByRole('link', { name: 'Étudier ce flop au solveur' }).click();
  await expect(page.getByRole('heading', { name: 'Solveur', level: 1 })).toBeVisible();
  await expect(page.getByText(/^Prêt/)).toBeVisible();
});

test('répondre en une seconde au flop, puis à chaque carte', async ({ page }) => {
  await page.goto('/#/etudier/solveur');
  await page.getByRole('button', { name: 'Résoudre' }).click();
  // Le temps affiché va du clic à la réponse. Les machines de test, chargées, ont droit à une marge.
  const answer = page.getByText(/^(Réponse en|Écart à l’équilibre)/);
  await expect(answer).toBeVisible();
  const seconds = /en ([\d,]+)\ss/.exec(await answer.innerText())![1];
  expect(Number(seconds.replace(',', '.'))).toBeLessThan(2);
  await page.getByRole('button', { name: /^Parole/ }).click();
  await page.getByRole('button', { name: 'trois de carreau', exact: true }).click();
  await expect(page.getByText(/^Turn\s: calcul relancé/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hors de position parle' })).toBeVisible();
  await page.getByRole('button', { name: /^Parole/ }).click();
  await page.getByRole('button', { name: /^Parole/ }).click();
  await page.getByRole('button', { name: 'sept de trèfle', exact: true }).click();
  await expect(page.getByText(/^Rivière\s: calcul relancé/)).toBeVisible();
});

test('partir du préflop et arriver sur un flop résolu', async ({ page }) => {
  await page.goto('/#/etudier');
  await page.getByRole('link', { name: 'Résoudre une situation' }).click();
  await page.getByRole('link', { name: 'En tête-à-tête' }).click();
  await expect(page.getByRole('heading', { name: 'Petite blinde parle' })).toBeVisible();
  await page.getByRole('button', { name: /^AA/ }).click();
  await expect(page.getByRole('table', { name: 'AA' }).getByRole('row')).toHaveCount(4);
  await page.getByRole('button', { name: /^Relancer à 2,5 bb/ }).click();
  await expect(page.getByRole('heading', { name: 'Grosse blinde parle' })).toBeVisible();
  await page.getByRole('button', { name: /^Suivre/ }).click();
  await page.getByRole('button', { name: 'Tirer un flop' }).click();
  await page.getByRole('button', { name: 'Résoudre ce flop' }).click();
  await expect(page.getByText(/^Réponse en/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByLabel('Pot, en bb')).toHaveValue('5');
  await page.goBack();
  await page.getByLabel('Situation').selectOption('bb-face-btn');
  await expect(page.getByRole('heading', { name: 'BB parle' })).toBeVisible();
});

test('imposer une stratégie, puis revenir à l’équilibre', async ({ page }) => {
  await page.goto(RIVER);
  await page.getByRole('button', { name: 'Résoudre' }).click();
  await page.getByRole('button', { name: /^Miser 7,5 bb/ }).click();
  await page.getByText('Imposer une stratégie ici').click();
  // En position suit toujours : les bluffs ne servent plus à rien.
  await page.getByLabel('Se coucher, en %').fill('0');
  await page.getByLabel('Suivre 7,5 bb, en %').fill('100');
  await page.getByRole('button', { name: 'Appliquer' }).click();
  await page.getByRole('button', { name: 'Recalculer contre cette stratégie' }).click();
  await expect(page.getByText('Une décision est imposée.')).toBeVisible();
  // La lecture reprend au début, là où l'adaptation de l'adversaire se voit d'abord.
  await expect(page.getByRole('button', { name: 'Revenir au début' })).toBeDisabled();
  await expect(page.getByText(/bb à l’équilibre$/)).toHaveCount(2);
  await expect(page.getByRole('button', { name: /^54o\s: Parole 100/ })).toBeVisible();
  await page.getByRole('button', { name: 'Revenir à l’équilibre' }).click();
  await expect(page.getByText('Une décision est imposée.')).toBeHidden();
});

test('enregistrer une solution, la rouvrir après rechargement, la supprimer', async ({ page }) => {
  await page.goto(RIVER);
  await page.getByRole('button', { name: 'Résoudre' }).click();
  await page.getByRole('button', { name: 'Enregistrer cette solution' }).click();
  await page.getByLabel('Nom de la solution').fill('Rivière polarisée');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(page.getByText('Solution enregistrée.')).toBeVisible();
  await page.reload();
  await page.goto('/#/etudier/solveur');
  await page.getByRole('link', { name: 'Rivière polarisée' }).click();
  await expect(page.getByRole('heading', { name: 'Hors de position parle' })).toBeVisible();
  await expect(page.getByLabel('Pot, en bb')).toHaveValue('10');
  await page.getByRole('button', { name: 'Supprimer Rivière polarisée' }).click();
  await page.getByRole('button', { name: 'Supprimer définitivement Rivière polarisée' }).click();
  await expect(page.getByRole('link', { name: 'Rivière polarisée' })).toHaveCount(0);
});

test('une seule porte : chaque situation ouvre le bon solveur, prérempli, en deux gestes', async ({
  page,
}) => {
  const from = async (name: string) => {
    await page.goto('/#/etudier');
    await page.getByRole('link', { name: 'Résoudre une situation' }).click();
    await page.getByRole('link', { name, exact: true }).click();
  };
  await from('En tête-à-tête');
  await expect(page.getByRole('heading', { name: 'Petite blinde parle' })).toBeVisible();
  await from('À une table de six');
  await expect(page.getByLabel('Situation')).toHaveValue('bb-face-btn');
  await expect(page.getByRole('heading', { name: /parle$/ })).toBeVisible();
  await from('En tournoi');
  await expect(page.getByLabel('Format')).toHaveValue('mtt');
  await from('À la rivière');
  await expect(page.getByRole('heading', { name: 'Solveur', level: 1 })).toBeVisible();
  await expect(page.locator('form .cartes .carte, form .carte')).toHaveCount(5);
  // Trois joueurs voient le flop à une table de six.
  await from('Au flop, au turn ou à la rivière');
  await expect(page.getByLabel('Joueurs')).toHaveValue('6');
  await expect(page.getByRole('heading', { name: 'SB parle' })).toBeVisible();
  // Le retour mène au choix de la situation, et les anciennes adresses répondent toujours.
  await page.getByRole('link', { name: 'Résoudre une situation' }).click();
  await expect(page.getByRole('heading', { name: 'Avant le flop' })).toBeVisible();
  for (const [path, title] of [
    ['preflop', 'Solveur préflop'],
    ['solveur', 'Solveur'],
    ['table', 'Solveur de table, de 2 à 9 joueurs'],
  ]) {
    await page.goto(`/#/etudier/${path}`);
    await expect(page.getByRole('heading', { name: title, level: 1, exact: true })).toBeVisible();
  }
});
