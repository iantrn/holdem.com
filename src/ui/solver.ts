import { useSyncExternalStore } from 'react';
import type { Problem } from '../strategy/solver.ts';
import type { SolverRequest, SolverResponse } from '../workers/solver-module.ts';
import {
  estimate,
  SolverSession,
  type Calculator,
  type Progress,
} from '../workers/solver-session.ts';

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

let estimator: Calculator | undefined;
export const estimateProblem = (problem: Problem) =>
  estimate((estimator ??= calculator()), problem);

/** Le calcul en cours ou terminé. Il survit à un changement d'écran, pas à un rechargement. */
export interface Study {
  /** Question posée, pour savoir si le formulaire a changé depuis. */
  key: string;
  problem: Problem;
  target: number;
  status: 'calcul' | 'pret' | 'erreur';
  session?: SolverSession;
  progress?: Progress;
  seconds: number;
  error?: string;
}
const LIMIT = 2000;

let current: Study | undefined;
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

async function run(study: Study, session: SolverSession): Promise<void> {
  const before = study.seconds;
  const started = performance.now();
  const alive = () => current?.key === study.key && current.session === session;
  const progress = await session.solve(study.target, LIMIT, (p) => {
    const seconds = before + (performance.now() - started) / 1000;
    if (alive()) set({ ...current!, progress: p, seconds });
  });
  if (alive()) set({ ...current!, progress, status: 'pret' });
}

export async function startStudy(key: string, problem: Problem, target: number): Promise<void> {
  current?.session?.close();
  const study: Study = { key, problem, target, status: 'calcul', seconds: 0 };
  set(study);
  const team = Array.from({ length: problem.board.length === 5 ? 1 : cores() }, calculator);
  try {
    const session = await SolverSession.open(problem, team);
    if (current !== study) return session.close();
    set({ ...study, session });
    await run(study, session);
  } catch (e) {
    team.forEach((c) => c.close());
    if (current?.key === key && (e as Error).message !== CLOSED)
      set({ ...study, status: 'erreur', error: (e as Error).message });
  }
}

export const stopStudy = (): void => current?.session?.stop();

/** Reprend le calcul là où il en était, vers un écart plus petit. */
export async function refineStudy(target: number): Promise<void> {
  if (!current?.session || current.status !== 'pret') return;
  const next: Study = { ...current, target, status: 'calcul' };
  set(next);
  try {
    await run(next, next.session!);
  } catch (e) {
    if (current?.key === next.key) set({ ...next, status: 'erreur', error: (e as Error).message });
  }
}
