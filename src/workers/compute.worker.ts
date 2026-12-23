import { handlers } from './handlers.ts';
import type { Request, Response } from './protocol.ts';

declare const self: DedicatedWorkerGlobalScope;

self.addEventListener('message', (event: MessageEvent<Request>) => {
  const { id, name, input } = event.data;
  let response: Response;
  try {
    response = { id, output: (handlers[name] as (x: unknown) => unknown)(input) };
  } catch (e) {
    response = { id, error: e instanceof Error ? e.message : String(e) };
  }
  self.postMessage(response);
});
