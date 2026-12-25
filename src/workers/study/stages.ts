import type { Stage } from './stage.ts';

/** Rues gardées : assez pour avancer et reculer dans un coup, et pour relire une main avec les calculs du bot. */
const KEPT = 40;

/** Rues déjà calculées. La plus anciennement servie sort la première. */
export class Stages {
  private readonly known = new Map<string, Stage[]>();

  /** Rue connue qui convient, ou nouveau calcul. */
  async get(key: string, fits: (x: Stage) => boolean, make: () => Promise<Stage>): Promise<Stage> {
    const known = this.known.get(key) ?? [];
    const hit = known.find(fits);
    if (known.length) {
      this.known.delete(key);
      this.known.set(key, known);
    }
    if (hit) return hit;
    const made = await make();
    this.known.set(key, [...known, made]);
    if (this.known.size > KEPT) this.known.delete(this.known.keys().next().value!);
    return made;
  }
}
