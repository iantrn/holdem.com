import type { JobName, Jobs, Request, Response } from '../workers/protocol.ts';

/** File d'attente unique vers le worker de calcul. Le worker est créé au premier besoin. */
let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (x: never) => void; reject: (e: Error) => void }>();

function failAll(message: string): void {
  for (const p of pending.values()) p.reject(new Error(message));
  pending.clear();
  worker?.terminate();
  worker = null;
}

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('../workers/compute.worker.ts', import.meta.url), { type: 'module' });
  worker.addEventListener('message', (event: MessageEvent<Response>) => {
    const p = pending.get(event.data.id);
    pending.delete(event.data.id);
    if ('error' in event.data) p?.reject(new Error(event.data.error));
    else p?.resolve(event.data.output as never);
  });
  worker.addEventListener('error', () => failAll('Le calcul a échoué.'));
  return worker;
}

export function compute<K extends JobName>(
  name: K,
  input: Jobs[K]['input'],
): Promise<Jobs[K]['output']> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    const request: Request<K> = { id, name, input };
    getWorker().postMessage(request);
  });
}
