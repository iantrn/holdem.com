export const plain = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’']/g, ' ').toLowerCase();

/** Vrai si tous les mots cherchés figurent dans le texte, sans tenir compte des accents. */
export function matchesText(text: string, search: string): boolean {
  const hay = plain(text);
  return plain(search)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}
