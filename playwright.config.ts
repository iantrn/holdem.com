import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
/** Exécutable du navigateur, si Playwright n'a pas le sien. */
const at = (path?: string) => (path ? { executablePath: path } : {});
/**
 * `npm run e2e:navigateurs` : le solveur de table dans Firefox et WebKit. À part, car `verify` doit passer sur
 * une machine qui n'a que Chromium. `FIREFOX` et `WEBKIT` : exécutables, si Playwright n'a pas les siens.
 */
const others = process.env.NAVIGATEURS
  ? [
      { name: 'firefox', device: 'Desktop Firefox', path: process.env.FIREFOX },
      { name: 'webkit', device: 'Desktop Safari', path: process.env.WEBKIT },
    ]
      .map(({ name, device, path }) => ({
        name,
        use: { ...devices[device], launchOptions: at(path) },
        testMatch: /(table|solveur|smoke|puzzles)\.spec\.ts/,
      }))
      // Les formats d'Apple, dans le moteur de Safari.
      .concat(
        ['iPad Pro 11', 'iPad Pro 11 landscape', 'iPhone 15'].map((device) => ({
          name: `${device} webkit`,
          use: { ...devices[device], launchOptions: at(process.env.WEBKIT) },
          testMatch: /(ipad|puzzles|faiblesses|duel)\.spec\.ts/,
        })),
      )
  : [];
/** Formats tactiles. Même moteur que Safari avec `NAVIGATEURS`, mais pas la même machine qu'un iPad. */
const touch = ['iPad Pro 11', 'iPad Pro 11 landscape', 'iPad Mini landscape', 'Pixel 7'].map(
  (device) => ({
    name: `${device} chromium`,
    use: { ...devices[device], browserName: 'chromium' as const },
    testMatch: /ipad\.spec\.ts/,
  }),
);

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
      testIgnore: /(mobile|ipad)\.spec\.ts/,
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'] },
      testMatch: /(mobile|ranges|puzzles|faiblesses|duel)\.spec\.ts/,
    },
    ...touch,
    ...others,
  ],
  // Les tests portent sur la version construite : lancer `npm run build` avant (fait par verify).
  webServer: {
    command: 'npm run preview',
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: true,
  },
});
