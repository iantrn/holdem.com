import { expect, test, type Page } from '@playwright/test';

/** Joue passivement jusqu'à la fin de la main. */
async function finish(page: Page) {
  const outcome = page.locator('.resultat');
  const passive = page.getByRole('button', { name: /Parole|^C Suivre|^Suivre/ });
  for (let i = 0; i < 40; i++) {
    await expect(outcome.or(passive.first())).toBeVisible({ timeout: 15_000 });
    if (await outcome.isVisible()) return;
    await page.keyboard.press('c');
    await page.waitForTimeout(150);
  }
}

/** Déplie « Autres actions », fermé jusque-là : la main suivante est le seul bouton en vue. */
async function others(page: Page) {
  await expect(page.locator('.suite > .bouton')).toHaveCount(1);
  for (const name of ['Enregistrer et relire', 'Rejouer la même donne', 'Changer de table'])
    await expect(page.getByRole('button', { name })).toBeHidden();
  await page.getByText('Autres actions').click();
}

test('jouer une main guidée, la relire, passer à la suivante', async ({ page }) => {
  await page.goto('/#/jouer');
  await page.getByText('Régler la table').click();
  await page.locator('select').first().selectOption('2');
  await page.getByLabel('Adversaires rapides').check();
  await page.getByRole('button', { name: 'Distribuer une main' }).click();
  await finish(page);
  await expect(page.locator('.resultat')).toContainText(/remporte|partagés/);

  await page.getByRole('button', { name: 'Main suivante' }).click();
  await expect(page.locator('.resultat')).toBeHidden();
  await finish(page);
  await others(page);
  await page.getByRole('button', { name: 'Enregistrer et relire' }).click();
  await expect(page).toHaveURL(/analyser\/main\//);
  await expect(page.getByRole('heading', { name: 'Vos décisions' })).toBeVisible();
  await page.goto('/#/analyser');
  await expect(page.getByRole('link', { name: /Main contre des bots/ })).toBeVisible();
});

test('la main en cours survit au rechargement', async ({ page }) => {
  await page.goto('/#/jouer?spot=tirage-couleur-max-flop');
  await page.getByRole('button', { name: 'Commencer' }).click();
  await expect(page.getByText('À vous de parler.')).toBeVisible();
  await page.getByRole('button', { name: 'Voir un indice' }).click();
  // La nature du conseil se lit d'emblée, les chiffres dans « Pourquoi ».
  await expect(page.locator('.conseil > p .etiquette')).toHaveText('Heuristique');
  await expect(page.getByRole('heading', { name: 'Ce qui est certain' })).toBeHidden();
  await page.locator('.conseil .volet summary', { hasText: 'Pourquoi' }).click();
  await expect(page.getByRole('heading', { name: 'Ce qui est certain' })).toBeVisible();
  const board = await page.locator('.table-tableau').innerText();
  await page.reload();
  await expect(page.getByText('À vous de parler.')).toBeVisible();
  expect(await page.locator('.table-tableau').innerText()).toBe(board);
  await page.getByRole('button', { name: /Suivre/ }).click();
  await expect(page.locator('.avis')).toContainText('Suivre');
  await expect(page.locator('.avis .etiquette')).toHaveText('Heuristique');
  await finish(page);
  await expect(page.locator('.resultat')).toContainText(/remporte|partagés/);
  // L'avis rejoint la relecture de la main, qui les réunit tous.
  await expect(page.locator('.bilan > li').first()).toContainText('Flop : Vous suivez');
  await expect(page.locator('.avis')).toBeHidden();
  await page.getByRole('link', { name: 'Revenir à la situation' }).click();
  await expect(page).toHaveURL(/tirage-couleur-max-flop/);
});

test('le mode défi ne montre aucune aide', async ({ page }) => {
  await page.goto('/#/jouer?spot=tirage-couleur-max-flop');
  await page.getByLabel(/^Défi/).check();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await expect(page.getByText('À vous de parler.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Voir un indice' })).toBeHidden();
  await page.getByRole('button', { name: 'Abandonner la main' }).click();
  await expect(page.getByRole('button', { name: 'Distribuer une main' })).toBeVisible();
});

test('en défi, le bilan arrive à la fin et dit la même chose que la revue', async ({ page }) => {
  await page.goto('/#/jouer');
  await page.getByText('Régler la table').click();
  await page.locator('select').first().selectOption('2');
  await page.getByLabel('Adversaires rapides').check();
  await page.getByLabel(/^Défi/).check();
  await page.getByRole('button', { name: 'Distribuer une main' }).click();
  const title = page.getByRole('heading', { name: 'Vos décisions' });
  const outcome = page.locator('.resultat');
  // Une main sans décision (tout le monde se couche) n'a rien à comparer : on en joue une autre.
  for (let hand = 0; hand < 5; hand++) {
    if (await outcome.isHidden()) {
      await expect(title).toBeHidden();
      await expect(page.locator('.avis')).toBeHidden();
    }
    await finish(page);
    await expect(title).toBeVisible();
    await expect(page.getByText('Relecture en cours…')).toBeHidden();
    if (await page.locator('.bilan').count()) break;
    await page.getByRole('button', { name: 'Main suivante' }).click();
    await expect(outcome).toBeHidden();
  }
  const verdicts = (list: string) =>
    page
      .locator(`${list} > li`)
      .evaluateAll((items) => items.map((li) => (li as HTMLElement).dataset.verdict));
  const atTable = await verdicts('.bilan');
  expect(atTable.length).toBeGreaterThan(0);
  await others(page);
  await page.getByRole('button', { name: 'Enregistrer et relire' }).click();
  await expect(page.locator('.decisions > li').first()).toBeVisible();
  expect(await verdicts('.decisions')).toEqual(atTable);
});

test('une situation reprise ne juge que les décisions prises à la table', async ({ page }) => {
  await page.goto('/#/jouer?spot=tirage-couleur-max-flop');
  await page.getByLabel(/^Défi/).check();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: /Se coucher/ }).click();
  await expect(page.locator('.resultat')).toBeVisible();
  // Le héros a aussi agi avant le flop, dans la situation donnée.
  await expect(page.locator('.bilan > li')).toHaveCount(1);
  await expect(page.locator('.bilan > li')).toContainText('Flop : Vous vous couchez');
  // Le verdict et sa nature se lisent d'emblée, l'explication en ouvrant la décision.
  const why = page.locator('.bilan > li p');
  await expect(page.locator('.bilan .verdict')).toBeVisible();
  await expect(page.locator('.jeu-cote .etiquette', { hasText: 'Heuristique' })).toBeVisible();
  await expect(why).toBeHidden();
  await page.locator('.bilan summary').click();
  await expect(why).toBeVisible();
  await expect(why).not.toBeEmpty();
  await page.locator('.jeu-cote .volet summary', { hasText: 'Détails' }).click();
  await expect(page.getByText('À travailler :')).toBeVisible();
});

test('Espace passe à la main suivante, sans voler la touche aux boutons', async ({ page }) => {
  await page.goto('/#/jouer');
  await page.getByText('Régler la table').click();
  await page.locator('select').first().selectOption('2');
  await page.getByLabel('Adversaires rapides').check();
  await page.getByRole('button', { name: 'Distribuer une main' }).click();
  const outcome = page.locator('.resultat');
  const reveal = page.getByLabel('Montrer toutes les cartes');
  await finish(page);
  await page.keyboard.press('Space');
  await expect(outcome).toBeHidden();

  // Après un clic sur la case, Espace passe à la suite ; au clavier, il coche et décoche.
  await finish(page);
  await others(page);
  await reveal.click();
  await expect(reveal).toBeChecked();
  await page.keyboard.press('Space');
  await expect(outcome).toBeHidden();

  // Sur « Autres actions », Espace ouvre le menu.
  await finish(page);
  await page.getByRole('button', { name: 'Main suivante' }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(outcome).toBeVisible();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  await expect(reveal).toBeFocused();
  await page.keyboard.press('Space');
  await expect(reveal).toBeChecked();
  await expect(outcome).toBeVisible();

  // Sur « Rejouer la même donne », Espace actionne ce bouton-là.
  const board = page.locator('.table-tableau');
  const cards = await board.innerText();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Rejouer la même donne' })).toBeFocused();
  await page.keyboard.press('Space');
  await finish(page);
  expect(await board.innerText()).toBe(cards);
});

test.describe('jouer en un geste', () => {
  const stored = (page: Page) =>
    page.evaluate(
      () =>
        new Promise<Record<string, unknown>>((resolve) => {
          const open = indexedDB.open('holdem-solo');
          open.onsuccess = () => {
            const get = open.result.transaction('kv').objectStore('kv').get('table');
            get.onsuccess = () => resolve(get.result as Record<string, unknown>);
          };
        }),
    );

  test('sur téléphone, la première main commence en un geste, face à deux bots faciles', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/#/jouer');
    const deal = page.getByRole('button', { name: 'Distribuer une main' });
    await expect(page.getByText('Contre 2 bots, 100 bb, guidé')).toBeVisible();
    const button = (await deal.boundingBox())!;
    const nav = (await page
      .getByRole('navigation', { name: 'Rubriques principales' })
      .boundingBox())!;
    expect(button.y + button.height).toBeLessThan(nav.y);
    await expect(page.getByRole('combobox')).toHaveCount(0);
    await deal.click();
    await expect(page.locator('.jeu-table')).toContainText('Débutant');
    await expect(page.locator('.jeu-table')).toContainText('Payeur');
  });

  test('une table prête distribue aussitôt et devient la table proposée', async ({ page }) => {
    await page.goto('/#/jouer');
    await page.getByRole('button', { name: 'Table de six' }).click();
    await page.getByRole('button', { name: 'Abandonner la main' }).click();
    await expect(page.getByText('Contre 5 bots, 100 bb, guidé')).toBeVisible();
    await page.getByRole('button', { name: 'Le solveur, tête-à-tête' }).click();
    await page.getByRole('button', { name: 'Abandonner la main' }).click();
    await expect(page.getByText('Contre le solveur, 100 bb, noté à la fin')).toBeVisible();
  });

  test('des réglages enregistrés restent les mêmes', async ({ page }) => {
    await page.goto('/#/jouer');
    await page.getByText('Régler la table').click();
    await page.getByRole('combobox', { name: 'Adversaires' }).selectOption('3');
    await page.getByRole('combobox', { name: 'Bot 3' }).selectOption('agressif');
    await page.getByRole('combobox', { name: 'Tapis au départ' }).selectOption('50');
    await page.getByLabel(/^Défi/).check();
    await page.getByLabel('Adversaires rapides').check();
    await page.getByRole('button', { name: 'Jouer avec ces réglages' }).click();
    await page.getByRole('button', { name: 'Abandonner la main' }).click();
    const saved = await stored(page);
    await page.reload();
    await expect(page.getByText('Contre 3 bots, 50 bb, défi sans aide')).toBeVisible();
    await page.getByRole('button', { name: 'Distribuer une main' }).click();
    await page.getByRole('button', { name: 'Abandonner la main' }).click();
    expect(await stored(page)).toEqual(saved);
    expect(saved).toMatchObject({ stack: 50, mode: 'defi', fast: true, duel: false });
  });
});

test('vingt mains de suite à la place choisie, sans une seule main à coucher d’entrée', async ({
  page,
}) => {
  test.slow();
  await page.goto('/#/jouer');
  await page.getByText('Régler la table').click();
  await page.getByRole('combobox', { name: 'Adversaires' }).selectOption('5');
  await page.getByRole('combobox', { name: 'Votre place' }).selectOption('CO');
  await page.getByLabel('Passer les mains à coucher d’entrée').check();
  await page.getByLabel('Adversaires rapides').check();
  // Le rythme n'est plus celui d'une vraie table, et l'écran le dit.
  await expect(page.getByText(/ne jugez pas votre patience ici/)).toBeVisible();
  await page.getByRole('button', { name: 'Jouer avec ces réglages' }).click();
  const turn = page.getByText('À vous de parler.');
  const outcome = page.locator('.resultat');
  const fold = page.getByRole('button', { name: /Se coucher/ });
  let passed = 0;
  for (let hand = 0; hand < 20; hand++) {
    // On parle d'emblée : ce qui précède est déjà joué.
    await expect(turn).toBeVisible();
    await expect(page.locator('.place-plaque', { hasText: 'Vous' })).toContainText('CO');
    await expect(page.locator('.table-tableau .carte:not(.carte-vide)')).toHaveCount(0);
    if (await page.getByText(/mains? passées?\./).count()) passed++;
    if (hand < 5) {
      // Le même avis que la table : une autre action que se coucher se défend.
      await page.getByRole('button', { name: 'Voir un indice' }).click();
      const others = page.locator('.conseil li').filter({ hasNotText: 'Se coucher' });
      await expect(others.filter({ hasText: /Recommandé|Acceptable/ }).first()).toBeVisible();
    }
    while (!(await outcome.isVisible())) {
      await expect(outcome.or(turn)).toBeVisible({ timeout: 15_000 });
      if (await fold.isVisible()) await fold.click();
      else if (await turn.isVisible()) await page.keyboard.press('c');
      await page.waitForTimeout(320);
    }
    await page.keyboard.press(' ');
    await expect(outcome).toBeHidden();
  }
  expect(passed).toBeGreaterThan(5);
  await page.getByRole('button', { name: 'Abandonner la main' }).click();
  await expect(page.locator('.porte-forte')).toContainText(
    'Contre 5 bots, 100 bb, guidé, toujours CO, sans les mains à coucher d’entrée',
  );
});

test('sur un téléphone, la mise du joueur ne couvre pas la ligne du pot', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/#/jouer');
  await page.getByText('Régler la table').click();
  await page.getByLabel('Votre place').selectOption('BB');
  await page.getByRole('button', { name: 'Distribuer une main' }).click();
  // Si tout le monde se couche avant la grosse blinde, la main finit sans décision : on passe à la suivante.
  const action = page.locator('.action-bar, .bouton-action').first();
  const next = page.getByRole('button', { name: 'Main suivante' });
  await expect(async () => {
    if (await next.isVisible()) await next.click();
    await expect(action).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  const pot = (await page.locator('.table-pot').boundingBox())!;
  const bet = (await page.locator('.place-heros .place-mise').boundingBox())!;
  expect(pot.y + pot.height).toBeLessThanOrEqual(bet.y + 1);
});
