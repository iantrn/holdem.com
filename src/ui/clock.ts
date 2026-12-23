/** Seul accès à l'heure et à l'aléa du navigateur côté interface. */
import { sfc32, type Rng } from '../domain/rng.ts';

export const now = (): number => Date.now();

export function randomSeed(): [number, number, number, number] {
  const s = crypto.getRandomValues(new Uint32Array(4));
  return [s[0], s[1], s[2], s[3]];
}
export const randomRng = (): Rng => sfc32(randomSeed());
