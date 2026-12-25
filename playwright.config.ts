import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
/**
 * `npm run e2e:navigateurs` : le solveur de table dans Firefox et WebKit. À part, car `verify` doit passer sur
 * une machine qui n'a que Chromium. `FIREFOX` et `WEBKIT` : exécutables, si Playwright n'a pas les siens.
 */
const others = process.env.NAVIGATEURS
  ? [
      { name: 'firefox', device: 'Desktop Firefox', path: process.env.FIREFOX },
      { name: 'webkit', device: 'Desktop Safari', path: process.env.WEBKIT },
    ].map(({ name, device, path }) => ({
      name,
      use: { ...devices[device], launchOptions: { executablePath: path } },
      testMatch: /(table|solveur|smoke|puzzles)\.spec\.ts/,
    }))
  : [];

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  workers: 4,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}/`, locale: 'fr-FR', serviceWorkers: 'block' },
  projects: [
    {
      name: 'bureau',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: /mobile\.spec\.ts/,
    },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /(mobile|puzzles)\.spec\.ts/ },
    ...others,
  ],
  // Les tests portent sur la version construite : lancer `npm run build` avant (fait par verify).
  webServer: {
    command: 'npm run preview',
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: true,
  },
});
