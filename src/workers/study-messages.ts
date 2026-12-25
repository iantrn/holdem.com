import type { AskOptions } from '../strategy/duel.ts';
import type { Situation } from '../strategy/situation.ts';
import type { Replay } from '../strategy/table.ts';
import type { Reply } from './study.ts';

/** Messages entre l'écran et le worker qui dirige l'étude. */
export type StudyRequest =
  /** `base` : adresse de la page, d'où partent les tables. `helpers` : calculateurs en plus. */
  | { type: 'ouvrir'; base: string; helpers: number }
  | { type: 'etudier'; id: number; situation: Situation; options: AskOptions & { budget?: number } }
  | { type: 'annuler'; id: number };

export type StudyResponse =
  | { type: 'pret'; milliseconds: number }
  /** Le coup rejoué arrive avant la réponse. */
  | { type: 'coup'; id: number; replay: Replay }
  | { type: 'reponse'; id: number; reply: Reply }
  | { type: 'echec'; id: number; error: string };
