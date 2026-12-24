import type { SolverRequest, SolverResponse } from './solver-module.ts';
import type { Calculator } from './solver-session.ts';

/** Un calculateur dans son propre fil. */
export function remoteCalculator(): Calculator {
  const worker = new Worker(new URL('./solver.worker.ts', import.meta.url), {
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
export const CLOSED = 'Calcul abandonné.';
