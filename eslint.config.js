import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const pureLayer = (forbidden) => ({
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        { group: forbidden, message: 'Couche pure : voir docs/architecture/ARCHITECTURE.md.' },
      ],
    },
  ],
  'no-restricted-globals': [
    'error',
    'window',
    'document',
    'indexedDB',
    'localStorage',
    'fetch',
    'navigator',
  ],
  'no-restricted-properties': [
    'error',
    { object: 'Math', property: 'random', message: 'Utiliser un Rng injecté.' },
    { object: 'Date', property: 'now', message: 'Passer le temps en paramètre.' },
  ],
});
const UI = ['react', 'react-dom', 'idb', '**/ui/**', '**/storage/**', '**/workers/**'];

export default defineConfig([
  globalIgnores([
    'dist',
    'node_modules',
    'test-results',
    'playwright-report',
    'public',
    'solver/target',
  ]),
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: true },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: ['src/domain/**/*.ts'],
    rules: pureLayer([...UI, '**/strategy/**', '**/training/**', '**/content/**']),
  },
  { files: ['src/strategy/**/*.ts'], rules: pureLayer([...UI, '**/training/**']) },
  { files: ['src/training/**/*.ts'], rules: pureLayer(UI) },
  { files: ['src/content/**/*.ts'], rules: pureLayer(UI) },
]);
