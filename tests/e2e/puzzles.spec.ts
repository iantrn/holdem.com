import { expect, test, type Page } from '@playwright/test';
import { SCENES } from '../../src/strategy/puzzle.ts';

const puzzle = (page: Page) => page.locator('[data-puzzle]');
const choices = (page: Page) => page.locator('.choix button');
const verdict = (page: Page) => page.locator('#puzzle-verdict');

async function open(page: Page, route = '/puzzles') {
  await page.goto(`/#${route}`);
  await expect(choices(page).first()).toBeVisible({ timeout: 20_000 });
}
/** Demande un type de puzzles et attend qu'un autre puzzle s'affiche. */
async function choose(page: Page, side: 'Mélangé' | 'Préflop' | 'Postflop') {
  const before = await puzzle(page).getAttribute('data-puzzle');
  await page.getByRole('button', { name: side, exact: true }).click();
  await expect(puzzle(page)).not.toHaveAttribute('data-puzzle', before!, { timeout: 20_000 });
}
/** Répond au hasard des positions, et rend le verdict lu. */
async function answer(page: Page, i = 0): Promise<string> {
  await choices(page).nth(i).click();
  await expect(verdict(page)).toBeFocused();
  return (await verdict(page).innerText()).trim();
}
/** Ouvre un volet de la correction, fermé jusque-là. */
async function unfold(page: Page, title: 'Pourquoi' | 'Détails') {
  const panel = page.locator('.puzzle-correction .volet', { hasText: title }).first();
  await expect(panel).not.toHaveAttribute('open');
  await panel.locator('summary').click();
}
/** Passe au puzzle suivant. Si la main continue, le bouton est rangé dans « Détails ». */
async function skip(page: Page) {
  await expect(page.getByText('Suite du coup en calcul…')).toBeHidden({ timeout: 20_000 });
  const next = page.getByRole('button', { name: 'Puzzle suivant' });
  if (await page.getByRole('button', { name: 'Continuer la main' }).isVisible()) {
    await expect(next).toBeHidden();
    await unfold(page, 'Détails');
  }
  await next.click();
}
const noOverflow = async (page: Page) => {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(wide).toBeLessThanOrEqual(page.viewportSize()!.width);
};

test('classique : préflop puis postflop, correction chiffrée et cote gardée', async ({ page }) => {
  await open(page);
  for (const side of ['Préflop', 'Postflop'] as const) {
    await choose(page, side);
    await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(
      side === 'Préflop' ? /^Préflop/ : /^(Flop|Turn|Rivière)/,
    );
    expect(await answer(page)).toMatch(/^(Meilleur coup|Acceptable|Erreur)$/);
    // Sans ouvrir de volet : chaque action et sa fréquence, le bon coup et le choix en toutes lettres, la nature.
    const main = page.locator('.puzzle-resultat');
    const bars = main.locator('.frequences > li');
    expect(await bars.count()).toBeGreaterThanOrEqual(2);
    await expect(bars.filter({ hasText: 'Meilleur coup' }).first()).toBeVisible();
    await expect(bars.filter({ hasText: 'vous' })).toHaveCount(1);
    await expect(bars.first()).toHaveText(/\d+\s%$/);
    await expect(
      main.getByText(side === 'Préflop' ? 'Approximation' : 'Solveur', { exact: true }),
    ).toBeVisible();
    // Le verdict se lit sans la couleur ; chaque action a sa fréquence, son EV et sa perte.
    await unfold(page, 'Détails');
    const rows = page.locator('.puzzle-actions tbody tr');
    expect(await rows.count()).toBeGreaterThanOrEqual(2);
    await expect(rows.first()).toContainText(/Meilleur coup|Acceptable|Erreur/);
    await expect(rows.first().locator('td')).toHaveCount(3);
    await expect(
      page.getByText(side === 'Préflop' ? 'Approximation.' : 'Solveur.', { exact: true }),
    ).toBeVisible();
    await expect(page.locator('.puzzle-gain')).toHaveText(
      side === 'Préflop' ? /^Cote préflop \d/ : /^Cote postflop \d/,
    );
    await unfold(page, 'Pourquoi');
    await expect(page.getByText('Pour approfondir :')).toBeVisible();
    if (side === 'Postflop')
      await expect(
        page.getByRole('img', { name: /^Range de .* selon la solution$/ }),
      ).toBeVisible();
    await noOverflow(page);
  }
  // La cote se relit après l'enregistrement : les deux côtés ont quitté leur valeur de départ.
  await expect(page.locator('.puzzle-cote')).not.toHaveText(/1\s000\s±\s314/);
  const rating = await page.locator('.puzzle-cote').innerText();
  await page.reload();
  await expect(page.locator('.puzzle-cote')).toHaveText(rating, { timeout: 20_000 });
});

test('une erreur mène à sa leçon, et la leçon à son puzzle', async ({ page }) => {
  await open(page, '/puzzles/theme/ouverture');
  for (let i = 0; (await answer(page, i % 2)) !== 'Erreur'; i++) {
    expect(i).toBeLessThan(20);
    await skip(page);
    await expect(choices(page).first()).toBeVisible();
  }
  // Sans ouvrir de volet.
  await page.locator('.puzzle-resultat').getByRole('link').click();
  await expect(page).toHaveURL(/apprendre\/choisir-ses-mains$/);
  await page.goto('/#/apprendre/choisir-ses-mains/quiz');
  const checks = page.locator('.controle');
  await expect(checks.first()).toBeVisible();
  for (let i = 0; i < (await checks.count()); i++)
    await checks.nth(i).locator('.choix button').first().click();
  const good = await checks.evaluateAll((list) =>
    list.map((c) =>
      [...c.querySelectorAll('.choix li')].findIndex(
        (li) => li.getAttribute('data-verdict') === 'best',
      ),
    ),
  );
  await page.getByRole('button', { name: 'Refaire le quiz' }).click();
  for (const [i, choice] of good.entries())
    await checks.nth(i).locator('.choix button').nth(choice).click();
  await page.getByRole('link', { name: /^S’exercer en puzzle/ }).click();
  await expect(page).toHaveURL(/puzzles\/theme\/ouverture$/);
  await expect(choices(page).first()).toBeVisible({ timeout: 20_000 });
});

test('la main continue sur la ligne solution après une réponse', async ({ page }) => {
  // Un peu plus d'une mise de continuation sur quatre a une suite à jouer : on en cherche une.
  await open(page, '/puzzles/theme/cbet');
  for (let i = 0; i < 40; i++) {
    await answer(page, i % 2);
    const go = page.getByRole('button', { name: 'Continuer la main' });
    await expect(page.getByText('Suite du coup en calcul…')).toBeHidden({ timeout: 20_000 });
    if (await go.isVisible()) {
      const same = await puzzle(page).getAttribute('data-puzzle');
      await go.click();
      await expect(choices(page).first()).toBeVisible();
      await expect(puzzle(page)).toHaveAttribute('data-puzzle', same!);
      return;
    }
    await skip(page);
    await expect(choices(page).first()).toBeVisible();
  }
  throw new Error('Aucune main ne continue en quarante puzzles.');
});

test('au clavier : répondre, relire le coup, demander un indice, passer au suivant', async ({
  page,
}) => {
  await open(page);
  // Après le flop, il y a toujours un coup à relire ; une ouverture en premier de parole n'en a pas.
  // Le premier puzzle peut déjà être postflop : attendre celui qui le remplace, sinon il efface la relecture.
  await choose(page, 'Postflop');
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(/^(Flop|Turn|Rivière)/, {
    timeout: 20_000,
  });
  const first = await puzzle(page).getAttribute('data-puzzle');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('button', { name: 'Suivant', exact: true })).toBeEnabled();
  await page.keyboard.press('i');
  await expect(page.locator('.puzzle-indice')).toBeVisible();
  await page.keyboard.press('1');
  await expect(verdict(page)).toBeFocused();
  // Espace continue la main s'il en reste, puis passe au suivant.
  for (let i = 0; i < 6; i++) {
    await expect(page.getByText('Suite du coup en calcul…')).toBeHidden({ timeout: 20_000 });
    await page.keyboard.press('Space');
    await expect(choices(page).first()).toBeVisible();
    if ((await puzzle(page).getAttribute('data-puzzle')) !== first) return;
    await page.keyboard.press('1');
  }
  throw new Error('Le puzzle suivant n’arrive pas.');
});

test('série : trois erreurs l’arrêtent, le score reste', async ({ page }) => {
  await page.goto('/#/puzzles/serie');
  await page.getByRole('button', { name: '5 minutes' }).click();
  await page.getByRole('button', { name: 'Démarrer la série' }).click();
  await expect(page.getByRole('timer')).toHaveText(/^[45]:\d\d$/, { timeout: 20_000 });
  let right = 0;
  let wrong = 0;
  while (wrong < 3) {
    await expect(choices(page).first()).toBeVisible({ timeout: 20_000 });
    if ((await answer(page, (right + wrong) % 2)) === 'Erreur') wrong++;
    else right++;
    await expect(page.getByText(`Erreurs : ${wrong} sur 3`)).toBeVisible();
    await page
      .getByRole('button', { name: wrong < 3 ? 'Puzzle suivant' : 'Voir le résultat' })
      .click();
  }
  await expect(page.getByRole('heading', { name: 'Trois erreurs' })).toBeVisible();
  await expect(page.getByText(`${right} sur ${right + wrong}`)).toBeVisible();
  await page.reload();
  await expect(page.getByText(`${right} sur ${right + wrong}`)).toBeVisible({ timeout: 20_000 });
});

test('série : changer de type ne permet pas de passer un puzzle', async ({ page }) => {
  await page.goto('/#/puzzles/serie');
  await page.getByRole('button', { name: 'Préflop', exact: true }).click();
  await page.getByRole('button', { name: 'Démarrer la série' }).click();
  await expect(puzzle(page)).toBeVisible({ timeout: 20_000 });
  const first = await puzzle(page).getAttribute('data-puzzle');
  await page.getByRole('button', { name: 'Postflop', exact: true }).click();
  await expect(page.getByText('Le type choisi s’applique au puzzle suivant.')).toBeVisible();
  await expect(puzzle(page)).toHaveAttribute('data-puzzle', first!);
  await answer(page);
  await page.getByRole('button', { name: 'Puzzle suivant' }).click();
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(/^(Flop|Turn|Rivière)/, {
    timeout: 20_000,
  });
});

test('sans les tables de flops, le préflop se joue et l’écran propose de recharger', async ({
  page,
}) => {
  // Quatre essais espacés avant d'abandonner.
  test.setTimeout(90_000);
  await page.route('**/tables/puzzles/*.flops.tab', (r) => r.abort());
  await page.goto('/#/puzzles');
  await page.getByRole('button', { name: 'Préflop', exact: true }).click();
  await expect(choices(page).first()).toBeVisible({ timeout: 20_000 });
  await answer(page);
  await page.getByRole('button', { name: 'Postflop', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Recharger la page' })).toBeVisible({
    timeout: 60_000,
  });
});

test('puzzle du jour : le même après rechargement, marqué comme joué', async ({ page }) => {
  await open(page, '/puzzles/jour');
  const mine = await puzzle(page).getAttribute('data-puzzle');
  await answer(page);
  await page.reload();
  await expect(puzzle(page)).toHaveAttribute('data-puzzle', mine!, { timeout: 20_000 });
  await expect(page.getByText('Déjà joué.')).toBeVisible();
});

test('entraînement par thème : seulement le thème choisi, sans toucher à la cote', async ({
  page,
}) => {
  await open(page);
  const before = await page.locator('.puzzle-cote').innerText();
  await page.getByRole('link', { name: 'Par thème' }).click();
  await page.getByRole('link', { name: /Défendre au flop/ }).click();
  for (let i = 0; i < 3; i++) {
    await expect(puzzle(page)).toHaveAttribute('data-puzzle', /^defense-cbet:/, {
      timeout: 20_000,
    });
    await answer(page);
    await skip(page);
    await expect(choices(page).first()).toBeVisible();
  }
  await page.getByRole('link', { name: 'Classique' }).click();
  await expect(page.locator('.puzzle-cote')).toHaveText(before, { timeout: 20_000 });
});

test('à trois joueurs : une approximation, sans cote ni statistique', async ({ page }) => {
  await open(page, '/puzzles/theme/trois');
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(/^Rivière/);
  await answer(page);
  // L'étiquette se lit sans ouvrir de volet, la méthode dans « Détails ».
  await expect(page.locator('.puzzle-resultat').getByText('Approximation')).toBeVisible();
  await unfold(page, 'Détails');
  await expect(page.getByText('Approximation.', { exact: true })).toBeVisible();
  await expect(page.getByText('Fin du puzzle')).toBeVisible({ timeout: 20_000 });
  // Une grille par adversaire.
  await unfold(page, 'Pourquoi');
  const rivals = page.getByRole('group', { name: 'Adversaire' }).getByRole('button');
  await expect(rivals).toHaveCount(2);
  const shown = page.getByRole('img', { name: /^Range de .* selon la solution$/ });
  const first = await shown.getAttribute('aria-label');
  await rivals.first().click();
  await expect(shown).not.toHaveAttribute('aria-label', first!);
  await expect(page.locator('.puzzle-gain')).toHaveCount(0);
  await noOverflow(page);
  await page.goto('/#/puzzles/bilan');
  await expect(page.locator('.bandeau')).toContainText(/Puzzles joués\s*0/);
});

test('une erreur se rejoue depuis le bilan et en sort une fois réussie', async ({ page }) => {
  await open(page);
  await choose(page, 'Préflop');
  let missed = '';
  let errors = 0;
  for (let i = 0; i < 30 && !missed; i++) {
    const id = await puzzle(page).getAttribute('data-puzzle');
    const wrong = (await answer(page, i % 2)) === 'Erreur';
    await expect(page.getByText('Suite du coup en calcul…')).toBeHidden({ timeout: 20_000 });
    if (wrong) errors++;
    // Une main qui continue reste à rejouer tant qu'elle n'est pas jouée en entier : on prend une main finie.
    // Celles laissées en route s'ajoutent à la liste, où la plus récente vient d'abord.
    const more = await page.getByRole('button', { name: 'Continuer la main' }).isVisible();
    if (wrong && !more) missed = id!;
    else {
      await skip(page);
      await expect(choices(page).first()).toBeVisible();
    }
  }
  const best = page.locator('.puzzle-actions tbody tr', { hasText: 'Meilleur coup' }).first();
  // Une action non notée se lit dans la correction sans être proposée : elle ne compte pas dans le rang.
  const right = await best.evaluate((e) =>
    [...e.parentElement!.children].filter((row) => !/non notée/i.test(row.textContent)).indexOf(e),
  );
  await page.getByRole('link', { name: 'Bilan' }).click();
  const replay = (n: number) =>
    page.getByRole('link', {
      name: n > 1 ? `Rejouer ${n} erreurs` : 'Rejouer 1 erreur',
      exact: true,
    });
  await replay(errors).click();
  await expect(puzzle(page)).toHaveAttribute('data-puzzle', missed, { timeout: 20_000 });
  expect(await answer(page, right)).toBe('Meilleur coup');
  await page.getByRole('button', { name: errors > 1 ? 'Erreur suivante' : 'Terminer' }).click();
  await page.getByRole('link', { name: 'Bilan' }).click();
  await expect(
    errors > 1 ? replay(errors - 1) : page.getByText('Les puzzles que vous ratez viendront ici.'),
  ).toBeVisible();
});

test('changer de type sans arrêt vide la réserve sans bloquer l’écran', async ({ page }) => {
  await open(page);
  for (let i = 0; i < 12; i++) await choose(page, i % 2 ? 'Postflop' : 'Préflop');
});

test('table pleine sur un téléphone étroit : rien ne se recouvre, à toutes les places', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 360, height: 740 });
  let full = 0;
  const scenes = ['ouverture', 'defense-blinde', 'squeeze', 'icm', 'cbet', 'defense-cbet'];
  const spots = Array.from({ length: 36 }, (_, i): [string, number] => {
    // En version 6, la graine 28 du c-bet ne donne aucune main assez nette. La 40 prend sa place.
    const seed = i + 1 === 28 ? 40 : i + 1;
    return [scenes[seed % 6], seed];
  });
  // Montants longs, « Miser 12,38 bb » : ils faisaient monter la barre des choix sur la plaque du joueur.
  spots.push(['cbet', 1], ['barrel', 1], ['barrel', 2]);
  for (const [scene, seed] of spots) {
    await page.goto(`/#/puzzles/revoir/${scene}/${seed}`);
    await expect(puzzle(page)).toHaveAttribute('data-puzzle', `${scene}:${seed}`, {
      timeout: 20_000,
    });
    await expect(choices(page).first()).toBeVisible();
    const { seats, hits } = await page.evaluate(() => {
      const boxes = (selector: string) =>
        [...document.querySelectorAll(`.puzzle ${selector}`)]
          .map((e) => ({ text: `${selector} ${e.textContent}`, box: e.getBoundingClientRect() }))
          .filter((x) => x.box.width);
      const list = [
        'h2',
        '.etiquettes > *',
        '.place-cartes',
        '.place-plaque',
        '.place-mise',
        '.place-main',
        '.place-heros .carte',
        '.table-pot',
      ].flatMap(boxes);
      const cut = (a: DOMRect, b: DOMRect) =>
        a.left < b.right - 2 &&
        b.left < a.right - 2 &&
        a.top < b.bottom - 2 &&
        b.top < a.bottom - 2;
      return {
        seats: Number(document.querySelector<HTMLElement>('.table')!.dataset.seats),
        hits: list.flatMap((a, i) =>
          list
            .slice(i + 1)
            .filter(
              (b) =>
                cut(a.box, b.box) &&
                // Les cartes d'un joueur touchent exprès sa plaque, et les deux du héros se suivent.
                !(/^\.place-(cartes|heros)/.test(a.text) && b.text.startsWith('.place-heros')) &&
                !(a.text.startsWith('.place-cartes') && b.text.startsWith('.place-plaque')) &&
                // Le nom de la main est accroché au bas de la plaque du joueur, et d'elle seule.
                !(/^\.place-plaque.*Vous/.test(a.text) && b.text.startsWith('.place-main')),
            )
            .map((b) => `${a.text} × ${b.text}`),
        ),
      };
    });
    // Sans défiler, les cartes du joueur se lisent en entier au-dessus des choix ; après le flop, le nom de sa main aussi.
    const hidden = await page.evaluate(
      (whole) => {
        const top = document.querySelector('.choix')!.getBoundingClientRect().top;
        const me = document.querySelector(whole ? '.place-main' : '.place-heros .carte')!;
        return Math.round(me.getBoundingClientRect().bottom - top);
      },
      scene.endsWith('cbet') || scene === 'barrel',
    );
    expect(hidden, `${scene} ${seed} : cartes du joueur sous les choix`).toBeLessThanOrEqual(0);
    if (seats >= 8) full++;
    expect(hits, `${scene} ${seed}, ${seats} places`).toEqual([]);
  }
  expect(full).toBeGreaterThan(5);
});

test('à 360 × 740, verdict, barres et bouton principal se voient sans défiler', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 360, height: 740 });
  // Sous la barre des boutons, rien ne se lit : c'est elle qui borne l'écran.
  const seen = () =>
    page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const bar = box('.suite');
      const nav = box('.nav-basse');
      return {
        fixed: getComputedStyle(document.querySelector('.suite')!).position,
        top: Math.min(...['#puzzle-verdict', '.puzzle-resultat > p'].map((s) => box(s).top)),
        bottom: [...document.querySelectorAll('.puzzle-resultat > :not(.suite)')].reduce(
          (low, e) => Math.max(low, e.getBoundingClientRect().bottom),
          0,
        ),
        bar: bar.top,
        overNav: bar.bottom - nav.top,
        parts: [...document.querySelector('.puzzle-resultat')!.children].map((e) => e.tagName),
      };
    });
  const check = async (where: string) => {
    await answer(page, 0);
    await expect(page.getByText('Suite du coup en calcul…')).toBeHidden({ timeout: 20_000 });
    await expect(page.locator('.volet[open]')).toHaveCount(0);
    const s = await seen();
    expect(s.fixed, where).toBe('fixed');
    expect(s.top, where).toBeGreaterThanOrEqual(0);
    expect(s.bottom, `${where} : le résultat passe sous le bouton`).toBeLessThanOrEqual(s.bar);
    expect(s.overNav, where).toBeLessThanOrEqual(0.5);
    // Rien d'autre que le verdict, une phrase, les barres, une explication et un seul bouton.
    expect(s.parts, where).toEqual(['DIV', 'P', 'UL', 'P', 'DIV']);
    await expect(page.locator('.suite :is(button, a)'), where).toHaveCount(1);
    for (const x of ['.puzzle-actions', '.puzzle-cote', '.puzzle-coup', '.puzzle-chiffres'])
      for (const e of await page.locator(x).all()) await expect(e, where).toBeHidden();
    // La table est passée au-dessus : le verdict commence l'écran.
    expect(s.top, where).toBeLessThan(40);
    await expect(verdict(page)).toBeInViewport({ ratio: 1 });
    for (const row of await page.locator('.frequences > li').all())
      await expect(row).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.suite button').first()).toBeInViewport({ ratio: 1 });
    await noOverflow(page);
  };
  // Tous les scénarios : le nombre d'actions et la longueur des phrases changent.
  for (const { id } of SCENES) {
    // Une graine sur dix environ ne donne pas de puzzle : la suivante la remplace.
    const none = page.getByText('ne peut plus être rejoué');
    for (let seed = 1; ; seed++) {
      await page.goto(`/#/puzzles/revoir/${id}/${seed}`);
      await expect(page.locator(`[data-puzzle="${id}:${seed}"] .choix`).or(none)).toBeVisible({
        timeout: 20_000,
      });
      if (await none.isHidden()) break;
    }
    await check(id);
  }
  // En classique, la cote tient sur la ligne du verdict.
  await open(page);
  await check('classique');
  const gain = page.locator('.puzzle-gain');
  await expect(gain).toBeInViewport({ ratio: 1 });
  const [a, b] = await Promise.all([gain.boundingBox(), verdict(page).boundingBox()]);
  expect(Math.abs(a!.y + a!.height / 2 - (b!.y + b!.height / 2))).toBeLessThan(12);
});

test.describe('hors ligne', () => {
  test.use({ serviceWorkers: 'allow' });
  test('les quatre modes se jouent sans réseau après une première visite', async ({
    page,
    context,
  }) => {
    await open(page);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    // Toutes les tables de puzzles sont gardées dès l'ouverture de l'écran.
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const names = (await caches.keys()).filter((k) => k.startsWith('holdem-puzzles-'));
            const all = await Promise.all(names.map(async (n) => (await caches.open(n)).keys()));
            return all.flat().length;
          }),
        { timeout: 30_000 },
      )
      .toBe(8);
    await context.setOffline(true);
    await page.reload();
    await open(page);
    await choose(page, 'Préflop');
    await choose(page, 'Postflop');
    await answer(page);
    await page.goto('/#/puzzles/jour');
    await expect(choices(page).first()).toBeVisible({ timeout: 20_000 });
    await answer(page);
    await open(page, '/puzzles/theme/ouverture');
    await expect(puzzle(page)).toHaveAttribute('data-puzzle', /^ouverture:/, { timeout: 20_000 });
    await page.goto('/#/puzzles/serie');
    await page.getByRole('button', { name: 'Démarrer la série' }).click();
    await expect(choices(page).first()).toBeVisible({ timeout: 20_000 });
    await answer(page);
  });
});
