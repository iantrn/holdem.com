import { rankOf, suitOf } from '../../src/domain/cards.ts';

/**
 * Évaluateur de référence, écrit indépendamment et volontairement naïf :
 * trie les groupes de rangs d'une main de cinq cartes, puis prend le maximum sur les 21 choix.
 */
function reference5(cards: number[]): number[] {
  const ranks = cards.map(rankOf).sort((a, b) => b - a);
  const flush = new Set(cards.map(suitOf)).size === 1;
  const distinct = [...new Set(ranks)];
  let straight = -1;
  if (distinct.length === 5) {
    if (ranks[0] - ranks[4] === 4) straight = ranks[0];
    if (ranks.join() === '12,3,2,1,0') straight = 3;
  }
  const groups = distinct
    .map((r) => [ranks.filter((x) => x === r).length, r])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const shape = groups.map((g) => g[0]).join('');
  const order = groups.map((g) => g[1]);
  if (flush && straight >= 0) return [8, straight];
  if (shape === '41') return [7, ...order];
  if (shape === '32') return [6, ...order];
  if (flush) return [5, ...order];
  if (straight >= 0) return [4, straight];
  if (shape === '311') return [3, ...order];
  if (shape === '221') return [2, ...order];
  if (shape === '2111') return [1, ...order];
  return [0, ...order];
}
export const compareArrays = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++)
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0);
  return 0;
};
export function reference7(cards: number[]): number[] {
  let best: number[] = [-1];
  for (let i = 0; i < 7; i++)
    for (let j = i + 1; j < 7; j++) {
      const v = reference5(cards.filter((_, k) => k !== i && k !== j));
      if (compareArrays(v, best) > 0) best = v;
    }
  return best;
}
/** Compare deux mains de sept cartes : positif si la première gagne, zéro si elles partagent. */
export const compareHands = (a: number[], b: number[]) =>
  compareArrays(reference7(a), reference7(b));
