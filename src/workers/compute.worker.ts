import { handlers } from './handlers.ts';
import type { JobName, Request, Response, Result } from './protocol.ts';

declare const self: DedicatedWorkerGlobalScope;

const run = <K extends JobName>({ id, name, input }: Request<K>): Result<K> => ({
  id,
  name,
  output: handlers[name](input),
});

self.addEventListener('message', ({ data }: MessageEvent<Request>) => {
  let response: Response;
  try {
    response = run(data);
  } catch (e) {
    response = { id: data.id, error: e instanceof Error ? e.message : String(e) };
  }
  self.postMessage(response);
});
