import { expect, test } from '@playwright/test';

const ROUTES = [
  '/',
  '/exercices',
  '/exercices/entrainement',
  '/exercices/question/spot:tirage-couleur-max-flop',
  '/analyser',
  '/analyser/saisir',
  '/analyser/importer',
  '/analyser/exemple/valeur-trois-rues',
  '/etudier',
  '/etudier/chartes',
  '/etudier/chartes/bb-face-co/memoire',
  '/etudier/ranges',
  '/etudier/ranges?format=mtt&joueurs=9&tapis=20&vue=ranges',
  '/etudier/ranges/nouvelle',
  '/etudier/equite',
  '/etudier/resoudre',
  '/etudier/solveur',
  '/etudier/table',
  '/etudier/cotes',
  '/etudier/combinaisons',
  '/etudier/tapis-courts',
  '/jouer',
  '/bibliotheque',
  '/bibliotheque/notes/nouvelle',
  '/puzzles',
  '/puzzles/serie',
  '/puzzles/jour',
  '/puzzles/theme',
  '/puzzles/bilan',
  '/statistiques',
  '/parametres',
  '/jouer?spot=tirage-couleur-max-flop',
  '/menu',
];

for (const route of ROUTES)
  test(`${route} tient dans la largeur d'un téléphone`, async ({ page }) => {
    await page.goto('/#' + route);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // window.innerWidth s'agrandit avec le contenu sur un téléphone : on compare à la largeur réelle.
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
  });
