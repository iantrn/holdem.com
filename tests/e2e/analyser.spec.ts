import { expect, test } from '@playwright/test';

const HAND = `Titre : Coup test
Héros : BB Ah9h
Adversaire : BTN KsQd
Tableau : 8h 4h Kc 2s 5h
Actions : f f f r2.5 f c / x b2.75 c / x x / b6 c`;

async function importHand(page: import('@playwright/test').Page) {
  await page.goto('/#/analyser/importer');
  await page.getByLabel('Texte de la main').fill(HAND);
  await page.getByRole('button', { name: 'Importer', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Coup test' })).toBeVisible();
}

test('une main importée se rejoue rue par rue et donne deux fois la même revue', async ({
  page,
}) => {
  await importHand(page);
  await expect(page.getByText('Étape 0 sur 13', { exact: false })).toBeVisible();
  const decisions = page.locator('.decisions');
  await expect(decisions.getByRole('button')).toHaveCount(5);
  const first = await page.locator('.lecteur-revue > section').first().innerText();

  const streets = page.getByRole('group', { name: 'Aller à une rue' });
  for (const [street, cards] of [
    ['Flop', 3],
    ['Turn', 4],
    ['Rivière', 5],
  ] as const) {
    await streets.getByRole('button', { name: street, exact: true }).click();
    await expect(page.locator('.table-tableau .carte:not(.carte-vide)')).toHaveCount(cards);
  }
  await page.keyboard.press('Home');
  await expect(page.getByText('Étape 0 sur 13', { exact: false })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Étape 1 sur 13', { exact: false })).toBeVisible();

  await decisions.getByRole('button').nth(2).click();
  await page.locator('.conseil .volet summary', { hasText: 'Pourquoi' }).click();
  await expect(page.getByRole('heading', { name: 'Ce qui est certain' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ce qui est estimé' })).toBeVisible();
  const detail = await page.getByLabel('Revue de la décision').innerText();

  await page.keyboard.press('End');
  await expect(page.getByText(/vous remportez .* avec une couleur/i)).toBeVisible();

  await page.reload();
  await expect(decisions.getByRole('button')).toHaveCount(5);
  expect(await page.locator('.lecteur-revue > section').first().innerText()).toBe(first);
  await decisions.getByRole('button').nth(2).click();
  await page.locator('.conseil .volet summary', { hasText: 'Pourquoi' }).click();
  expect(await page.getByLabel('Revue de la décision').innerText()).toBe(detail);
});

test('un import illégal est refusé avec la raison', async ({ page }) => {
  await page.goto('/#/analyser/importer');
  await page.getByLabel('Texte de la main').fill(HAND.replace('KsQd', 'AhQd'));
  await page.getByRole('button', { name: 'Importer', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('deux fois');
});

test('saisir une main au clic, l’annoter puis la supprimer', async ({ page }) => {
  await page.goto('/#/analyser/saisir');
  await page.getByLabel('Joueurs').selectOption('2');
  await page.getByLabel('Vos cartes').fill('AsAd');
  await expect(page.getByText('que faites-vous ?', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: /^Relancer à/ }).click();
  await page.getByRole('button', { name: /^Suivre/ }).click();
  await expect(page.getByText(/Ajoutez les cartes du flop/)).toBeVisible();
  await page.getByLabel('Tableau').fill('2c 7d Jh');
  await page.getByRole('button', { name: 'Parole' }).click();
  await page.getByRole('button', { name: '½ pot' }).click();
  await page.getByRole('button', { name: /^Miser/ }).click();
  await page.getByRole('button', { name: 'Se coucher' }).click();
  await page.getByLabel('Titre').fill('Deux as');
  await page.getByRole('button', { name: 'Enregistrer et relire' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Deux as' })).toBeVisible();

  await page.getByLabel('Vos remarques').fill('Bien joué');
  await page.getByRole('button', { name: 'Enregistrer les notes' }).click();
  await expect(page.getByText('Notes enregistrées.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Vos remarques')).toHaveValue('Bien joué');

  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await page.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(page.getByText('Aucune main enregistrée', { exact: false })).toBeVisible();
});

test('essayer une autre ligne laisse l’original intact', async ({ page }) => {
  await importHand(page);
  await page.locator('.decisions').getByRole('button').nth(2).click();
  await page.getByRole('link', { name: 'Essayer une autre ligne' }).click();
  await page.getByRole('button', { name: 'Se coucher' }).click();
  await page.getByRole('button', { name: 'Enregistrer et relire' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Coup test (variante)');
  await page.goto('/#/analyser');
  await expect(page.getByRole('link', { name: 'Coup test', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Coup test (variante)' })).toBeVisible();
});
