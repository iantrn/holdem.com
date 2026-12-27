import { expect, test, type Page } from '@playwright/test';
import { preview } from 'vite';

const open = (query: string) => `/#/etudier/table?joueurs=9&${query}`;
const FLOP = 'ligne=f+f+f+f+f+f+250+f+c';
const reliability = (page: Page) => page.getByRole('region', { name: 'Fiabilité' });

test('suivre un coup de neuf joueurs jusqu’à la rivière, avec la fiabilité de chaque réponse', async ({
  page,
}) => {
  await page.goto('/#/etudier');
  await page.getByRole('link', { name: 'Résoudre une situation' }).click();
  await page.getByRole('link', { name: 'À une autre table' }).click();
  await expect(page.getByRole('heading', { name: 'UTG parle' })).toBeVisible();
  await expect(reliability(page)).toContainText('Approximation.');
  await page.getByText('Comment cette réponse est obtenue').click();
  await expect(reliability(page)).toContainText('non mesurée');
  await expect(reliability(page)).toContainText('prises en compte');
  for (const name of ['UTG+1', 'MP', 'LJ', 'HJ', 'CO', 'BTN']) {
    await page
      .getByRole('button', { name: /^Se coucher/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: `${name} parle` })).toBeVisible();
  }
  await page.getByRole('button', { name: /^Relancer à 2,5 bb/ }).click();
  await page
    .getByRole('button', { name: /^Se coucher/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'BB parle' })).toBeVisible();
  await page.getByRole('button', { name: /^Suivre 1,5 bb/ }).click();

  await expect(page.getByText('Indiquez le flop.')).toBeVisible();
  await page.getByLabel('Tableau').fill('Qs Jh 2h');
  await expect(page.getByRole('heading', { name: 'BB parle' })).toBeVisible();
  await page
    .getByRole('button', { name: /^Parole/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'BTN parle' })).toBeVisible();
  await page
    .getByRole('button', { name: /^Parole/ })
    .first()
    .click();
  await page.getByLabel('Tableau').fill('Qs Jh 2h 8d');
  await expect(page.getByText(/^Turn, pot de/)).toBeVisible();
  // Un montant libre entre dans le calcul de la rue suivante.
  await page.getByLabel(/^Autre montant/).fill('4');
  await page.getByRole('button', { name: 'Jouer ce montant' }).click();
  await expect(page.getByRole('heading', { name: 'BTN parle' })).toBeVisible();
  await page.getByRole('button', { name: /^Suivre 4 bb/ }).click();
  await page.getByLabel('Tableau').fill('Qs Jh 2h 8d 3c');
  await expect(page.getByText(/^Rivière, pot de/)).toBeVisible();
  await expect(reliability(page)).toContainText('Résolu.');

  // Une case ouvre ses combinaisons ; un clic sur la ligne revient en arrière.
  await page.getByRole('button', { name: /^AQo/ }).click();
  await page.getByRole('button', { name: 'Début du coup' }).click();
  await expect(page.getByRole('heading', { name: 'UTG parle' })).toBeVisible();
});

test('trois joueurs, quatre joueurs et tapis inégaux : jamais mieux qu’annoncé', async ({
  page,
}) => {
  await page.goto(open('ligne=f+f+f+f+f+f+250+c+c&tableau=Qs+Jh+2h'));
  await expect(reliability(page)).toContainText('Approximation sans garantie.');
  await page.goto('/#/etudier');
  await page.goto(open('ligne=f+f+f+f+f+250+c+c+c&tableau=Qs+Jh+2h'));
  await expect(reliability(page)).toContainText('Heuristique.');

  await page.goto('/#/etudier');
  await page.goto('/#/etudier/table?joueurs=3&format=spin&tapis=20+8+30&ligne=2000+c+c');
  const end = page.getByText('Plus personne n’a de décision à prendre');
  await expect(end).toBeVisible();
  await expect(page.getByText(/^Pot principal de 24\sbb/)).toBeVisible();
  await expect(page.getByText(/^Pot annexe de 24\sbb/)).toBeVisible();
});

test('un formulaire incomplet et un coup impossible disent quoi corriger', async ({ page }) => {
  await page.goto(open(''));
  await page.getByLabel('Tapis, en bb').fill('100 50');
  await expect(page.getByRole('alert')).toContainText('un par place');
  await page.getByLabel('Tapis, en bb').fill('100');
  await expect(page.getByRole('heading', { name: 'UTG parle' })).toBeVisible();
  await page.goto('/#/etudier');
  await page.goto(open('ligne=150'));
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Revenir d’un pas' }).click();
  await expect(page.getByRole('heading', { name: 'UTG parle' })).toBeVisible();
});

test('l’interface reste fluide pendant le calcul, et une réponse dépassée est abandonnée', async ({
  page,
}) => {
  await page.goto(open(`${FLOP}+x+x&tableau=Qs+Jh+2h+8d`));
  await expect(reliability(page)).toBeVisible();
  // Nouvelle question à chaque frappe : seule la dernière compte.
  const board = page.getByLabel('Tableau');
  const gap = page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let last = performance.now();
        let worst = 0;
        const end = last + 1500;
        const step = (now: number) => {
          worst = Math.max(worst, now - last);
          last = now;
          if (now < end) requestAnimationFrame(step);
          else resolve(worst);
        };
        requestAnimationFrame(step);
      }),
  );
  await board.fill('Qs Jh 2h 9d');
  await board.fill('Qs Jh 2h Td');
  await board.fill('Qs Jh 2h Kd');
  expect(await gap).toBeLessThan(200);
  await expect(page.getByText(/^Turn, pot de/)).toBeVisible();
});

test.describe('hors ligne', () => {
  test.use({ serviceWorkers: 'allow' });
  test('une table déjà ouverte répond sans serveur, une autre dit pourquoi elle manque', async ({
    page,
  }) => {
    // Un serveur à part, que l'on arrête : la coupure vaut aussi pour les workers, dans tous les navigateurs.
    const server = await preview({ preview: { port: 0 }, logLevel: 'silent' });
    const base = server.resolvedUrls!.local[0];
    try {
      await page.goto(base);
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await page.goto(base + open('').slice(1));
      await expect(reliability(page)).toBeVisible();
    } finally {
      await server.close();
    }
    await page.reload();
    await expect(reliability(page)).toContainText('Approximation.');
    await page.getByLabel('Tapis, en bb').fill('40');
    await expect(page.getByRole('alert')).toContainText('Table non téléchargée');
  });
});

test('aucune plaque ne couvre une carte, une mise ou sa voisine, de 2 à 9 joueurs', async ({
  page,
}) => {
  test.setTimeout(60_000);
  for (const width of [1440, 1100, 375]) {
    await page.setViewportSize({ width, height: 900 });
    for (const players of [2, 3, 4, 6, 8, 9]) {
      await page.goto(`/#/etudier`);
      await page.goto(`/#/etudier/table?joueurs=${players}`);
      await expect(reliability(page)).toBeVisible();
      const hits = await page.evaluate(() => {
        const boxes = (selector: string) =>
          [...document.querySelectorAll(`.table ${selector}`)].map((e) => ({
            text: `${selector} ${e.textContent}`,
            box: e.getBoundingClientRect(),
          }));
        const plates = boxes('.place-plaque');
        const others = [...boxes('.carte-vide'), ...boxes('.place-mise'), ...boxes('.table-pot')];
        return plates.flatMap((a, i) =>
          [...plates.slice(i + 1), ...others]
            .filter(
              ({ box }) =>
                a.box.left < box.right - 1 &&
                box.left < a.box.right - 1 &&
                a.box.top < box.bottom - 1 &&
                box.top < a.box.bottom - 1,
            )
            .map((b) => `${a.text} × ${b.text}`),
        );
      });
      expect(hits, `${players} joueurs, ${width} px`).toEqual([]);
    }
  }
});

test('le bouton du donneur ne couvre aucun texte, même quand sa place est couchée', async ({
  page,
}) => {
  test.setTimeout(60_000);
  // Il se couche d'entrée, puis après avoir relancé : sa mise reste devant lui.
  for (const width of [1440, 1100, 375, 360]) {
    await page.setViewportSize({ width, height: 900 });
    for (const players of [3, 4, 6, 8, 9]) {
      const before = Array.from({ length: players - 3 }, () => 'f');
      for (const end of [['f'], ['f', '300'], ['250', '1000', '2500', 'f']]) {
        await page.goto(`/#/etudier`);
        const line = [...before, ...end].join('+');
        await page.goto(`/#/etudier/table?joueurs=${players}&ligne=${line}`);
        await expect(page.locator('.place-couchee .bouton-donneur')).toBeVisible();
        const hits = await page.evaluate(() => {
          const button = document.querySelector('.bouton-donneur')!;
          const plate = button.closest('.place-plaque')!;
          const meets = (a: Element, selector: string) => {
            const x = a.getBoundingClientRect();
            return [...document.querySelectorAll(`.table :is(${selector})`)]
              .filter((e) => {
                const y = e.getBoundingClientRect();
                return (
                  e !== a &&
                  y.width > 0 &&
                  x.left < y.right - 1 &&
                  y.left < x.right - 1 &&
                  x.top < y.bottom - 1 &&
                  y.top < x.bottom - 1
                );
              })
              .map((e) => `${a.className} × ${e.className} ${e.textContent}`);
          };
          const { left, right } = plate.getBoundingClientRect();
          return [
            ...meets(button, '.place-position, .place-tapis'),
            ...meets(plate, '.place-plaque, .place-mise, .table-pot, .carte'),
            ...(left < 0 || right > innerWidth ? ['plaque hors de l’écran'] : []),
          ];
        });
        expect.soft(hits, `${players} joueurs, ${width} px, ${line}`).toEqual([]);
      }
    }
  }
});

test('dans la main tenue, la seconde carte ne couvre ni l’enseigne ni le numéro de la première', async ({
  page,
}) => {
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // Une grande main avec deux dix, puis une petite par thème.
    for (const route of ['puzzles/revoir/barrel/2', 'exercices']) {
      await page.goto(`/#/${route}`);
      const hand = page.locator('.cartes-tenues:has(.carte > span)');
      await expect(hand.first()).toBeVisible();
      const hidden = await hand.evaluateAll((hands) =>
        hands.flatMap((h) => {
          if (!h.checkVisibility()) return [];
          h.scrollIntoView({ block: 'center', behavior: 'instant' });
          const first = h.firstElementChild!;
          // La grande enseigne passe sous la seconde carte : la petite la répète.
          return [...first.children]
            .slice(0, 2)
            .filter((mark) => {
              const { right, top, height } = mark.getBoundingClientRect();
              return [0.3, 0.5, 0.7].some((y) => {
                const under = document.elementsFromPoint(right - 1, top + height * y);
                return !under.includes(first) || under.includes(h.lastElementChild!);
              });
            })
            .map((mark) => `${mark.tagName} ${first.getAttribute('aria-label')}`);
        }),
      );
      expect(hidden, `${route}, ${width} px`).toEqual([]);
    }
  }
});

test('sur téléphone, une place couchée au bouton tient dans l’écran et laisse lire la vôtre', async ({
  page,
}) => {
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 740 });
    for (const players of [3, 4, 5, 6, 7, 8, 9]) {
      await page.goto('/#/etudier');
      await page.goto(`/#/etudier/table?joueurs=${players}`);
      await expect(page.locator('.table .place')).toHaveCount(players);
      // Le bouton passe d'une place à l'autre : la page suivante recommence à neuf.
      const out = await page.evaluate(() => {
        // La table des exercices et des puzzles, sans les réglages propres au solveur.
        document.querySelector('.solveur-noeud')?.classList.remove('solveur-noeud');
        const button = document.querySelector('.bouton-donneur')!;
        const seats = [...document.querySelectorAll('.table .place')];
        const height = (seat: Element) =>
          Number((seat as HTMLElement).style.getPropertyValue('--y'));
        // Votre place est toujours celle du bas.
        const [hero, ...others] = seats.sort((a, b) => height(b) - height(a));
        hero.classList.add('place-heros');
        hero.querySelector('.place-nom')!.innerHTML =
          '<span class="place-position">UTG</span><span>Vous</span>';
        hero.querySelector('.place-tapis')!.textContent = '87,5 bb';
        const yours = hero.querySelector('.place-plaque')!.getBoundingClientRect();
        for (const seat of others) {
          seat.classList.remove('place-active');
          seat.classList.add('place-couchee');
          seat.querySelector('.place-cartes')?.remove();
          seat.querySelector('.place-tapis')!.textContent = 'couché';
        }
        return others.flatMap((seat) => {
          const plate = seat.querySelector('.place-plaque')!;
          const position = plate.querySelector('.place-position')!;
          const name = position.textContent;
          position.textContent = 'BTN';
          plate.append(button);
          const { left, right, top, bottom } = plate.getBoundingClientRect();
          position.textContent = name;
          const covers =
            left < yours.right - 1 &&
            yours.left < right - 1 &&
            top < yours.bottom - 1 &&
            yours.top < bottom - 1;
          return [
            ...(left < 0 || right > innerWidth ? [`${name} sort : ${left} à ${right}`] : []),
            ...(covers ? [`${name} couvre votre plaque`] : []),
          ];
        });
      });
      expect(out, `${players} joueurs, ${width} px`).toEqual([]);
    }
  }
});
