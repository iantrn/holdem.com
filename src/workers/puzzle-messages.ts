import type { Reject } from './puzzle-module.ts';

/** Messages entre l'écran et les workers de puzzles. */
export type PuzzleRequest =
  /** `base` : adresse de la page, d'où partent les tables. */
  | { type: 'ouvrir'; base: string; flops: boolean }
  /**
   * Situation du puzzle après les actions `path` du joueur. `whole` : attendre la table qui manque,
   * au lieu de rejeter la graine.
   */
  | {
      type: 'poser';
      id: number;
      scene: number;
      seed: number;
      path: readonly number[];
      whole?: boolean | undefined;
    };

export type PuzzleReply =
  | { type: 'pret'; version: string }
  /** Une ligne de flops de plus est lisible. */
  | { type: 'ligne'; line: number }
  | { type: 'panne'; error: string }
  /** Aucune table de flops n'a pu se lire. Le préflop reste jouable. */
  | { type: 'sans-flops'; error: string }
  | { type: 'puzzle'; id: number; text: string }
  | { type: 'rejet'; id: number; reason: Reject }
  | { type: 'echec'; id: number; error: string };
