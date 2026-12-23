import { useSyncExternalStore } from 'react';
import type { Lock, Problem, Seat, SolverHands, Spot } from '../strategy/solver.ts';
import { encodeProblem } from '../strategy/solver.ts';
import type { SolverRequest, SolverResponse } from '../workers/solver-module.ts';
import {
  estimate,
  SolverSession,
  type Calculator,
  type Line,
  type Progress,
} from '../workers/solver-session.ts';
import {
  readStreet,
  solveStreet,
  StreetReader,
  type Reading,
  type StreetSolution,
} from '../workers/street.ts';

function calculator(): Calculator {
  const worker = new Worker(new URL('../workers/solver.worker.ts', import.meta.url), {
    type: 'module',
  });
  let next = 1;
  const pending = new Map<
    number,
    { resolve: (x: { value: number; output: Float32Array }) => void; reject: (e: Error) => void }
  >();
  const fail = (text: string) => {
    pending.forEach((p) => p.reject(new Error(text)));
    pending.clear();
  };
  worker.addEventListener('message', ({ data }: MessageEvent<SolverResponse>) => {
    const p = pending.get(data.id);
    pending.delete(data.id);
    if ('error' in data) p?.reject(new Error(data.error));
    else p?.resolve(data);
  });
  worker.addEventListener('error', () => fail('Le calcul a échoué.'));
  return {
    call: (name, args = [], input) =>
      new Promise((resolve, reject) => {
        pending.set(next, { resolve, reject });
        worker.postMessage({ id: next++, name, args, input } satisfies SolverRequest);
      }),
    close: () => {
      worker.terminate();
      fail(CLOSED);
    },
  };
}
const CLOSED = 'Calcul abandonné.';

const cores = () => Math.min(16, Math.max(1, navigator.hardwareConcurrency || 4));
/** Un module WebAssembly plafonne à 4 Go ; on laisse aussi la moitié de la mémoire à l'appareil. */
export const memoryLimit = (): number =>
  Math.min(cores() * 3500, ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) * 500);

let helper: Calculator | undefined;
export const estimateProblem = (problem: Problem) => estimate((helper ??= calculator()), problem);

/** Équité exacte de chaque main de `player` contre la range adverse telle qu'elle arrive ici. */
export async function equityAt(
  problem: Problem,
  player: Seat,
  spot: Spot,
  line: Line,
): Promise<Float32Array> {
  helper ??= calculator();
  const board = [...problem.board, ...line.streets.map((s) => s.card)];
  const input = Float32Array.from([board.length, ...board, ...spot.reach[1 - player]]);
  // Envoyés d'un trait : aucun autre problème ne peut se glisser entre les deux.
  const [, { output }] = await Promise.all([
    helper.call('create', [], encodeProblem(problem)),
    helper.call('equities', [player], input),
  ]);
  return output;
}

/* Calculs en une seconde */

/** Le temps accordé à une rue, du clic à la réponse. */
export const SECOND = 1000;
/** Mise en route des calculateurs et lecture des résultats, hors itérations. */
const MARGIN = 120;
/** Plus petit que ce que l'écran distingue : inutile d'aller au-delà. */
const FINE = 0.001;

let team: Calculator[] | undefined;
/** Prépare les calculateurs d'avance : leur démarrage ne compte plus dans la seconde. */
export const warmUp = (): Calculator[] => (team ??= Array.from({ length: cores() }, calculator));

/** Un calcul à la fois : ils partagent les mêmes calculateurs. */
let queue: Promise<unknown> = Promise.resolve();
export function solveInASecond(problem: Problem): Promise<StreetSolution> {
  const run = async () => {
    try {
      return await solveStreet(problem, warmUp(), {
        deadline: performance.now() + SECOND - MARGIN,
        target: FINE,
        now: () => performance.now(),
      });
    } catch (e) {
      // Un module à court de mémoire reste inutilisable : on repart de zéro.
      team?.forEach((c) => c.close());
      team = undefined;
      throw e;
    }
  };
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}

/** `seconde` : chaque rue en une seconde. `complet` : toutes les cartes, jusqu'à l'écart demandé. */
export type Mode = { type: 'seconde' } | { type: 'complet'; target: number };

/** De quoi lire une solution, quelle que soit la façon dont elle a été calculée. */
export interface Solution {
  problem: Problem;
  hands: [SolverHands, SolverHands];
  street: StreetSolution;
  look: (line: Line) => Promise<Reading>;
}

/** Le calcul en cours ou terminé. Il survit à un changement d'écran. */
export interface Study {
  /** Question posée, pour savoir si le formulaire a changé depuis. */
  key: string;
  /** Change à chaque réponse, pour relire l'écran. */
  version: number;
  problem: Problem;
  mode: Mode;
  status: 'calcul' | 'pret' | 'erreur';
  solution?: Solution;
  progress?: Progress;
  seconds: number;
  /** Gains à l'équilibre, avant d'imposer une décision. */
  before?: StreetSolution;
  error?: string;
}
const LIMIT = 2000;

let current: Study | undefined;
let session: SolverSession | undefined;
let version = 0;
const listeners = new Set<() => void>();
function set(next: Study | undefined): void {
  current = next;
  listeners.forEach((l) => l());
}
export const useStudy = (): Study | undefined =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );

/** Solution dont les rues suivantes se résolvent à la demande. */
function lazily(street: StreetSolution): Solution {
  const reader = new StreetReader(street, solveInASecond);
  return {
    problem: street.problem,
    hands: street.hands,
    street,
    look: (line) => reader.look(line),
  };
}

/** Ouvre une solution enregistrée, sans rien recalculer. */
export function openStudy(key: string, street: StreetSolution, mode: Mode, seconds: number): void {
  session?.close();
  session = undefined;
  set({
    key,
    version: ++version,
    problem: street.problem,
    mode,
    status: 'pret',
    solution: lazily(street),
    progress: { iterations: street.iterations, gap: street.gap },
    seconds,
  });
}

export async function startStudy(
  key: string,
  problem: Problem,
  mode: Mode,
  before?: StreetSolution,
): Promise<void> {
  session?.close();
  session = undefined;
  const study: Study = {
    key,
    version: ++version,
    problem,
    mode,
    before,
    status: 'calcul',
    seconds: 0,
  };
  set(study);
  const alive = () => current?.version === study.version;
  const started = performance.now();
  try {
    if (mode.type === 'seconde') {
      const street = await solveInASecond(problem);
      if (alive())
        set({
          ...study,
          status: 'pret',
          solution: lazily(street),
          progress: { iterations: street.iterations, gap: street.gap },
          seconds: (performance.now() - started) / 1000,
        });
      return;
    }
    const own = Array.from({ length: problem.board.length === 5 ? 1 : cores() }, calculator);
    const opened = await SolverSession.open(problem, own).catch((e: unknown) => {
      own.forEach((c) => c.close());
      throw e;
    });
    if (!alive()) return opened.close();
    session = opened;
    await run(study, opened, mode.target);
  } catch (e) {
    if (alive() && (e as Error).message !== CLOSED)
      set({ ...study, status: 'erreur', error: (e as Error).message });
  }
}

/** Calcul complet, par étapes, jusqu'à l'écart visé. */
async function run(study: Study, opened: SolverSession, target: number): Promise<void> {
  const alive = () => current?.version === study.version && session === opened;
  const started = performance.now();
  const seconds = () => study.seconds + (performance.now() - started) / 1000;
  const progress = await opened.solve(target, LIMIT, (p) => {
    if (alive()) set({ ...current!, progress: p, seconds: seconds() });
  });
  const street = await readStreet(opened, study.problem);
  if (!alive()) return;
  set({
    ...current!,
    progress,
    seconds: seconds(),
    status: 'pret',
    solution: {
      problem: study.problem,
      hands: opened.hands,
      street,
      look: async (line) => ({ spot: await opened.look(line), gap: progress.gap, sample: null }),
    },
  });
}

export const stopStudy = (): void => session?.stop();

/** Va plus loin : reprend le calcul complet, ou le commence après une réponse en une seconde. */
export async function refineStudy(): Promise<void> {
  if (current?.status !== 'pret') return;
  const { key, problem, mode, progress, before } = current;
  if (mode.type === 'seconde' || !session)
    return startStudy(
      key,
      { ...problem, sample: null },
      { type: 'complet', target: 0.005 },
      before,
    );
  const gap = progress!.gap;
  const target = gap > mode.target ? mode.target : gap / 2;
  const next: Study = {
    ...current,
    version: ++version,
    mode: { type: 'complet', target },
    status: 'calcul',
    solution: undefined,
  };
  set(next);
  try {
    await run(next, session, target);
  } catch (e) {
    if (current?.version === next.version && (e as Error).message !== CLOSED)
      set({ ...next, status: 'erreur', error: (e as Error).message });
  }
}

/** Impose une décision et recalcule : l'adversaire répond au mieux. Liste vide : tout redevient libre. */
export async function lockStudy(locks: Lock[]): Promise<void> {
  if (current?.status !== 'pret' || !current.solution) return;
  const { key, problem, mode, solution } = current;
  const before = current.before ?? solution.street;
  return startStudy(key, { ...problem, locks }, mode, locks.length ? before : undefined);
}
