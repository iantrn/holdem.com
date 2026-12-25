import type { AskOptions } from '../strategy/duel.ts';
import type { Situation } from '../strategy/situation.ts';
import type { Replay } from '../strategy/table.ts';
import type { StudyRequest, StudyResponse } from '../workers/study-messages.ts';
import type { Reply } from '../workers/study.ts';

interface Waiting {
  resolve: (r: Reply) => void;
  reject: (e: Error) => void;
  onReplay?: ((r: Replay) => void) | undefined;
}
let worker: Worker | undefined;
let next = 1;
const waiting = new Map<number, Waiting>();

/** Le worker calcule aussi : au plus un fil par cœur. */
const helpers = () => Math.min(8, navigator.hardwareConcurrency || 4) - 1;

/** Ouvre le solveur de table. L'appeler d'avance retire son démarrage de la première réponse. */
export function openStudy(): Worker {
  if (worker) return worker;
  const made = new Worker(new URL('../workers/study.worker.ts', import.meta.url), {
    type: 'module',
  });
  worker = made;
  made.addEventListener('message', ({ data }: MessageEvent<StudyResponse>) => {
    if (data.type === 'pret') return;
    const w = waiting.get(data.id);
    if (data.type === 'coup') return w?.onReplay?.(data.replay);
    waiting.delete(data.id);
    if (data.type === 'reponse') w?.resolve(data.reply);
    else w?.reject(new Error(data.error));
  });
  made.addEventListener('error', () => {
    // Un worker qui tombe ne répondra plus : le suivant repart de zéro.
    made.terminate();
    worker = undefined;
    waiting.forEach((w) => w.reject(new Error('Le calcul a échoué.')));
    waiting.clear();
  });
  post(made, { type: 'ouvrir', base: document.baseURI, helpers: Math.max(0, helpers()) });
  return made;
}
const post = (to: Worker, message: StudyRequest) => to.postMessage(message);

/**
 * Stratégie pour la décision au bout de `situation`, en moins d'une seconde une fois les tables chargées.
 * `signal` arrête le calcul ; `onReplay` reçoit l'état de la table avant la réponse.
 */
export function studySituation(
  situation: Situation,
  {
    signal,
    onReplay,
    ...options
  }: {
    signal?: AbortSignal;
    onReplay?: ((r: Replay) => void) | undefined;
    budget?: number;
  } & AskOptions = {},
): Promise<Reply> {
  const to = openStudy();
  const id = next++;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject, onReplay });
    post(to, { type: 'etudier', id, situation, options });
    signal?.addEventListener('abort', () => post(to, { type: 'annuler', id }), {
      once: true,
    });
  });
}
