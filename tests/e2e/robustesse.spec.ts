import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

/** Main en tête-à-tête : le bouton a relancé, la grosse blinde (vous) doit répondre. */
const GAME = {
  seed: 'essai',
  setup: {
    button: 0,
    smallBlind: 50,
    bigBlind: 100,
    stacks: [10_000, 10_000],
    holes: ['7s2d', 'AhKh'],
    board: 'Qh8h3c5s9d',
  },
  actions: [{ type: 'raise', to: 250 }],
  given: 0,
  hero: 1,
  bots: ['equilibre', null],
  mode: 'guide',
  fast: true,
};

/** Écrit la main en cours telle que l'application la garde. */
async function store(page: Page, game: unknown) {
  await page.goto('/#/jouer');
  await expect(page.getByRole('heading', { level: 1, name: 'Jouer' })).toBeVisible();
  await page.evaluate(
    (value) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('holdem-solo');
        open.onsuccess = () => {
          const tx = open.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(value, 'partie');
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(new Error('écriture impossible'));
        };
      }),
    game,
  );
  await page.reload();
}

async function importText(page: Page, text: string) {
  await page.goto('/#/analyser/importer');
  await page.getByLabel('Texte de la main').fill(text);
  await page.getByRole('button', { name: 'Importer', exact: true }).click();
}
const HAND = (n: number) => `Titre : Main ${n}\nJoueurs : 2\nHéros : BTN AhKh\nActions : r2.5 f`;

for (const [name, game] of [
  ['incomplète', { seed: 'x' }],
  ['avec un bot inconnu', { ...GAME, bots: ['disparu', null] }],
] as const)
  test(`une main gardée ${name} ne bloque pas la table`, async ({ page }) => {
    await store(page, game);
    await expect(page.getByRole('button', { name: 'Distribuer une main' })).toBeVisible();
  });

test('un double clic ne joue qu’une décision', async ({ page }) => {
  await store(page, GAME);
  const call = page.getByRole('button', { name: /Suivre/ });
  await expect(call).toBeVisible();
  const box = (await call.boundingBox())!;
  const at = [box.x + box.width * 0.85, box.y + box.height / 2] as const;
  await page.mouse.click(...at);
  await page.waitForTimeout(120);
  await page.mouse.click(...at);
  await page.waitForTimeout(500);
  await expect(page.getByRole('button', { name: /Parole/ })).toBeVisible();
  await expect(page.getByText('À vous de parler.')).toBeVisible();
});

test('après une décision au clavier, le focus reste sur les actions', async ({ page }) => {
  await store(page, GAME);
  await page.getByRole('button', { name: /Suivre/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /Parole/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Actions possibles' })).toBeFocused();
});

test('un calcul en échec pendant le tour d’un bot peut être relancé', async ({ page }) => {
  await store(page, { ...GAME, actions: [] });
  await page.route('**/*worker*', (r) => r.abort());
  await page.reload();
  await expect(page.getByText(/Le bot n’a pas pu jouer/)).toBeVisible();
  await page.unroute('**/*worker*');
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await expect(page.locator('.resultat').or(page.getByText('À vous de parler.'))).toBeVisible();
});

test('jouer la suite prévient qu’une main est en cours', async ({ page }) => {
  await store(page, GAME);
  await page.goto('/#/jouer?spot=tirage-couleur-max-flop');
  await expect(page.getByText(/Vous avez une main en cours/)).toBeVisible();
});

test('deux onglets : l’un écrit une note, l’autre des étiquettes', async ({ page, context }) => {
  await importText(page, HAND(1));
  await expect(page).toHaveURL(/analyser\/main\//);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.getByLabel('Vos remarques sur cette main')).toBeVisible();
  await page.getByLabel('Vos remarques sur cette main').fill('À garder');
  await page.getByRole('button', { name: 'Enregistrer les notes' }).click();
  await expect(page.getByText('Notes enregistrées.')).toBeVisible();
  await expect(other.getByLabel('Vos remarques sur cette main')).toHaveValue('À garder');
  const tags = other.getByLabel('Étiquettes, séparées par des virgules');
  await tags.fill('bluff');
  await tags.blur();
  await expect(other.getByText('Étiquettes enregistrées.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Vos remarques sur cette main')).toHaveValue('À garder');
  await expect(page.getByLabel('Étiquettes, séparées par des virgules')).toHaveValue('bluff');
});

test('les mains exportées en texte ou en sauvegarde se réimportent', async ({ page }) => {
  await importText(page, `${HAND(1)}\n---\n${HAND(2)}`);
  await expect(page.getByText('2 mains importées.')).toBeVisible();
  const save = async (route: string, button: string) => {
    await page.goto(route);
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: button }).click(),
    ]);
    return readFile(await file.path(), 'utf8');
  };
  const text = await save('/#/bibliotheque/mains', 'Exporter en texte');
  const backup = await save('/#/parametres', 'Exporter mes données');
  await importText(page, text);
  await expect(page.getByText('2 mains importées.')).toBeVisible();
  await page.reload();
  await importText(page, backup);
  await expect(page.getByText('2 mains importées.')).toBeVisible();
  await page.goto('/#/bibliotheque/mains');
  await expect(page.locator('.rayon > li')).toHaveCount(6);
});

test('une note non enregistrée survit au changement d’écran', async ({ page }) => {
  await page.goto('/#/bibliotheque/notes/nouvelle');
  await page.getByLabel('Titre').fill('Brouillon');
  await page.getByRole('link', { name: 'Statistiques' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Statistiques' })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel('Titre')).toHaveValue('Brouillon');
  await expect(page.getByText('Modifications non enregistrées.')).toBeVisible();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page).toHaveURL(/notes\/[0-9a-f-]{36}$/);
  await page.goto('/#/bibliotheque/notes/nouvelle');
  await expect(page.getByLabel('Titre')).toHaveValue('');
});

test('refaire le défi du jour ne gonfle pas la cote', async ({ page }) => {
  await page.goto('/#/exercices/defi');
  await page.locator('.choix button').first().click();
  await expect(page.getByText(/^Cote [\d\s]+ \(/)).toBeVisible();
  await page.reload();
  await page.locator('.choix button').first().click();
  await expect(page.getByText(/Question déjà vue/)).toBeVisible();
});

test('le focus suit la question suivante et le Rush', async ({ page }) => {
  await page.goto('/#/exercices/entrainement');
  await page.locator('.choix button').first().click();
  await page.getByRole('button', { name: 'Question suivante' }).click();
  await expect(page.locator('.question h2')).toBeFocused();
  await page.goto('/#/exercices/rush');
  await page.getByRole('button', { name: 'Démarrer le Rush' }).click();
  await expect(page.locator('.question h2')).toBeFocused();
});

test('les raccourcis d’une touche se désactivent', async ({ page }) => {
  await page.goto('/#/parametres');
  await page.getByLabel('Désactivés').click();
  await expect(page.locator('html')).toHaveAttribute('data-shortcuts', 'inactifs');
  await page.goto('/#/exercices/defi');
  await expect(page.locator('.choix kbd').first()).toBeHidden();
  await page.keyboard.press('1');
  await page.waitForTimeout(200);
  await expect(page.locator('.correction')).toHaveCount(0);
});
