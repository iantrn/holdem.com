import { call, load } from './solver-module.ts';
import { appFile } from './app-file.ts';
import url from './solver.wasm?url';
import type { SolverRequest, SolverResponse } from './solver-module.ts';

declare const self: DedicatedWorkerGlobalScope;

const ready = appFile(url)
  .then((r) => r.arrayBuffer())
  .then(load);

self.addEventListener('message', (event: MessageEvent<SolverRequest>) => {
  const { id, name, args, input } = event.data;
  ready
    .then((module) => {
      const { value, output } = call(module, name, args, input);
      self.postMessage({ id, value, output } satisfies SolverResponse, [output.buffer]);
    })
    .catch((e: unknown) => {
      const error = e instanceof Error ? e.message : String(e);
      self.postMessage({ id, error } satisfies SolverResponse);
    });
});
