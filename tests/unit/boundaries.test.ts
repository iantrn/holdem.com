import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Limites du produit : pas d'adversaire humain, pas d'économie.
 * Le contrôle porte sur tout le code source : modèle de données, routes, textes affichés.
 */
const FORBIDDEN: [RegExp, string][] = [
  [/\b(wallet|portefeuille|bankroll)\b/i, 'portefeuille'],
  [/\b(gems?|gemmes?|coins?|pièces? d'or|XP)\b/, "monnaie d'expérience"],
  [/\b(deposit|withdraw(al)?|dépôts?|cash-?out|payout|encaisser)\b/i, 'flux monétaire'],
  [/\b(buy-?in|cave d'entrée|jackpot|freeroll)\b/i, 'entrée payante'],
  [/\b(stripe|paypal|checkout|abonnement|premium)\b/i, 'paiement'],
  [
    /\b(leaderboard|classement (public|général|mondial|des joueurs)|matchmaking|spectat\w+)\b/i,
    'compétition entre humains',
  ],
  [/\b(chat|messagerie|forum|clubs?|follower|newsfeed)\b/i, 'social'],
  [/(accountBalance|userBalance|soldeTotal|totalWinnings|lifetimeProfit)/i, 'solde persistant'],
  [/\b(websocket|webrtc|socket\.io)\b/i, 'temps réel'],
  [/chess\.?com/i, 'marque tierce'],
];

/** Usages légitimes, jugés par le sens. Chaque entrée doit rester justifiée. */
const ALLOWED: { file: RegExp; text: RegExp; reason: string }[] = [];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    return e.isDirectory() ? files(path) : [path];
  });
}

describe('limites du produit', () => {
  const sources = [...files('src'), 'index.html', 'public/manifest.webmanifest'].filter((f) =>
    /\.(tsx?|js|json|css|html|webmanifest)$/.test(f),
  );

  it('ne contient ni économie, ni social, ni jeu entre humains', () => {
    const hits: string[] = [];
    for (const file of sources) {
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          for (const [pattern, label] of FORBIDDEN) {
            const match = pattern.exec(line);
            if (match && !ALLOWED.some((a) => a.file.test(file) && a.text.test(line)))
              hits.push(`${file}:${i + 1} [${label}] ${match[0]}`);
          }
        });
    }
    expect(hits).toEqual([]);
  });

  it("n'appelle aucun service externe", () => {
    const hits = sources.flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/https?:\/\/[^\s'"`)<]+/g)]
        .map((m) => m[0])
        .filter((url) => !url.startsWith('http://www.w3.org/'))
        .map((url) => `${file}: ${url}`),
    );
    expect(hits).toEqual([]);
  });

  it('ne configure aucune intégration continue distante', () => {
    expect(existsSync('.github/workflows')).toBe(false);
  });
});
