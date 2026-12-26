import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

async function writeNote(page: Page, title: string, body: string, tags: string) {
  await page.goto('/#/bibliotheque/notes/nouvelle');
  await page.getByLabel('Titre').fill(title);
  await page.getByLabel('Texte').fill(body);
  await page.getByLabel('Étiquettes, séparées par des virgules').fill(tags);
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page).toHaveURL(/notes\/[0-9a-f-]{36}$/);
}
const content = async (page: Page, click: string) => {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: click }).click(),
  ]);
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
};

test('enregistrer, chercher, étiqueter, exporter et supprimer une note', async ({ page }) => {
  await writeNote(page, 'Défense contre BTN', 'Suivre plus large.', 'préflop');
  await writeNote(page, 'Petite paire', 'Viser le brelan.', 'tapis');
  await page.goto('/#/bibliotheque/notes');
  await expect(page.locator('.rayon > li')).toHaveCount(2);
  await page.getByLabel('Rechercher').fill('defense');
  await expect(page.locator('.rayon > li')).toHaveCount(1);
  const exported = await content(page, 'Exporter ces résultats');
  expect(exported.text).toContain('Suivre plus large.');
  expect(exported.text).not.toContain('brelan');

  await page.getByLabel('Rechercher').fill('');
  await page.locator('.ligne-champs select').selectOption('tapis');
  await expect(page.locator('.rayon > li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Gérer Petite paire' }).click();
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await page.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(page.getByText('« Petite paire » est supprimé.')).toBeVisible();
  await page.reload();
  await expect(page.locator('.rayon > li')).toHaveCount(1);
});

test('exporter, tout effacer puis importer redonne les données', async ({ page }) => {
  await writeNote(page, 'À garder', 'Contenu', '');
  await page.goto('/#/parametres');
  await page.getByLabel('Clair').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const { name, text } = await content(page, 'Exporter mes données');
  expect(name).toMatch(/^holdem-solo-\d{4}-\d\d-\d\d\.json$/);

  await page.getByRole('button', { name: 'Effacer toutes mes données' }).click();
  await page.getByRole('button', { name: 'Tout effacer' }).click();
  await expect(page.getByText('Toutes les données sont effacées.')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.goto('/#/bibliotheque/notes');
  await expect(page.locator('.rayon > li')).toHaveCount(0);

  await page.goto('/#/parametres');
  const input = page.getByLabel('Fichier d’export');
  await input.setInputFiles({
    name: 'x.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  });
  await expect(page.getByRole('alert')).toContainText('Holdem Solo');
  await input.setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.getByText(/1 note/)).toBeVisible();
  await page.getByRole('button', { name: 'Remplacer mes données' }).click();
  await page.getByRole('button', { name: 'Remplacer', exact: true }).click();
  await expect(page.getByText('Données importées.')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.goto('/#/bibliotheque/notes');
  await expect(page.getByRole('link', { name: 'À garder' })).toBeVisible();
});

test('les statistiques suivent les réponses et annoncent les petits échantillons', async ({
  page,
}) => {
  await page.goto('/#/statistiques');
  await expect(page.getByText('Aucune réponse sur cette période.')).toBeVisible();
  await page.goto('/#/exercices/defi');
  await page.locator('.choix button').first().click();
  await expect(page.locator('.correction')).toBeVisible();
  await page.goto('/#/statistiques');
  await expect(page.getByText(/trop peu pour conclure/).first()).toBeVisible();
  // L'accueil sait que le défi est fait : la séance du jour ne le propose plus.
  await page.goto('/#/');
  await expect(page.getByText('Réussite sur la dernière réponse')).toBeVisible();
  await expect(page.locator('.accueil-seance header p')).toHaveText('10 questions');
});

test('le sens des erreurs se lit dans les réponses déjà données', async ({ page }) => {
  await page.goto('/#/statistiques');
  // Réponses écrites dans la base comme l'aurait fait une version précédente.
  await page.evaluate(async () => {
    const base = await new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open('holdem-solo');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(new Error('base fermée'));
    });
    const tx = base.transaction('attempts', 'readwrite');
    for (let i = 0; i < 14; i++)
      tx.objectStore('attempts').add({
        at: Date.now() - i * 1000,
        questionId: 'spot:tirage-couleur-max-flop',
        kind: 'spot',
        mode: 'theme',
        concepts: ['tirages'],
        difficulty: 2,
        street: 'flop',
        position: 'BB',
        stack: 100,
        verdict: 'mistake',
        choice: 0,
        ms: 10,
      });
    await new Promise((ok) => (tx.oncomplete = ok));
    base.close();
  });
  await page.reload();
  const section = page.locator('section', {
    has: page.getByRole('heading', { name: 'Sens de vos erreurs' }),
  });
  const row = section.getByRole('row', { name: /Se coucher à tort/ });
  await expect(row).toContainText('100 % (78 à 100 %)');
  await expect(row).toContainText('14');
});
