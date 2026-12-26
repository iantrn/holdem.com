import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const CSP = [
  "default-src 'self'",
  // Le solveur est un module WebAssembly : aucun autre code compilé à la volée n'est permis.
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Politique de sécurité ajoutée au build uniquement : le serveur de dev a besoin de scripts inline. */
function csp(): Plugin {
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP } },
    ],
  };
}

/** Enlève des icônes leurs clés React : elles ne servent qu'aux avertissements du mode développement. */
function iconKeys(): Plugin {
  return {
    name: 'icon-keys',
    apply: 'build',
    transform: (code, id) =>
      /lucide-react.*\/icons\//.test(id)
        ? { code: code.replace(/,\s*key: "\w+"/g, ''), map: null }
        : null,
  };
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listFiles(join(dir, e.name)) : [join(dir, e.name)],
  );
}

/** Écrit la liste des fichiers produits dans dist/sw.js pour le fonctionnement hors ligne. */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved: (c) => {
      outDir = c.build.outDir;
    },
    closeBundle() {
      // Les tables du solveur se chargent à la demande, dans leur propre cache.
      const tables = join(outDir, 'tables') + sep;
      const files = listFiles(outDir).filter(
        (f) => !f.endsWith('sw.js') && !f.endsWith('.map') && !f.startsWith(tables),
      );
      const hash = createHash('sha256');
      for (const f of files.sort()) hash.update(f).update(readFileSync(f));
      const urls = ['./', ...files.map((f) => './' + relative(outDir, f).replaceAll('\\', '/'))];
      const source = readFileSync('src/sw.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace("['__FILES__']", JSON.stringify(urls));
      writeFileSync(join(outDir, 'sw.js'), source);
    },
  };
}

const SHARED = new RegExp(
  `[\\\\/](${[
    'CardField|ConfirmButton|Decisions|PokerTable|RangeGrid|Rate|TagsField|Verdict|Volet',
    'ui.(clock|compute|download|study)',
    'content.(concepts|titles)',
    'domain.(record|text)',
    'training.(stats|decisions)',
    'icons.(check|minus|x|chevron-right)',
  ].join('|')})\\.(tsx?|mjs)$`,
);

export default defineConfig({
  base: './',
  plugins: [react(), iconKeys(), csp(), serviceWorker()],
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // Les petites pièces que plusieurs écrans partagent, absentes du premier chargement : un seul
            // fichier plutôt que quinze, qui se compriment mal et coûtent chacun une requête.
            {
              name: 'commun',
              test: SHARED,
              includeDependenciesRecursively: false,
            },
          ],
        },
      },
    },
  },
});
