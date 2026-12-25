import type { PreflopSolution } from '../strategy/preflop-solver.ts';
import { encodeReplay } from '../strategy/table.ts';
import { library } from './library.ts';
import { remoteCalculator } from './remote.ts';
import { call, load } from './solver-module.ts';
import type { Calculator } from './solver-session.ts';
import { appFile } from './app-file.ts';
import url from './solver.wasm?url';
import { Study } from './study.ts';
import type { StudyRequest, StudyResponse } from './study-messages.ts';
import { tableFiles } from './table-files.ts';

declare const self: DedicatedWorkerGlobalScope;
const send = (message: StudyResponse) => self.postMessage(message);

/** Coups entiers à deux, livrés avec l'application. */
const DUELS = import.meta.glob<string>('../strategy/data/preflop/*.json', {
  query: '?url',
  import: 'default',
  eager: true,
});

/** Temps de calcul sans rendre la main : au-delà, une annulation attendrait. */
const TURN = 8;
/** Un coup à deux sans action : la plus petite question valable. */
const FIRST_CALL = encodeReplay(
  {
    button: 0,
    stacks: [1000, 1000],
    small: 50,
    big: 100,
    ante: 0,
    bigAnte: 0,
    straddles: [],
    dead: 0,
    rake: { rate: 0, cap: 0, noFlopNoDrop: true },
  },
  null,
  [],
  [],
);
const CANCELLED = 'Calcul annulé.';
const cancelled = new Set<number>();
let running = 0;
let yielded = 0;
const { port1, port2 } = new MessageChannel();
let resume: (() => void) | undefined;
port1.onmessage = () => resume?.();
/** Laisse passer les messages en attente, puis arrête le calcul s'il a été annulé. */
async function breathe(): Promise<void> {
  if (performance.now() - yielded < TURN) return;
  await new Promise<void>((resolve) => {
    resume = resolve;
    port2.postMessage(0);
  });
  yielded = performance.now();
  if (cancelled.has(running)) throw new Error(CANCELLED);
}

async function open(base: string, helpers: number): Promise<Study> {
  const bytes = appFile(url).then((r) => r.arrayBuffer());
  const module = await load(await bytes);
  // Ce worker calcule lui-même : seul, il suffit à toutes les situations.
  const local: Calculator = {
    call: (name, args = [], input) =>
      new Promise((resolve) => resolve(call(module, name, args, input))),
    close: () => {},
  };
  const others = typeof Worker === 'undefined' ? 0 : helpers;
  const team = [local, ...Array.from({ length: others }, remoteCalculator)];
  // Prêts seulement quand chacun a chargé son module.
  await Promise.all(team.map((c) => c.call('replay_table', [], FIRST_CALL)));
  const duel = async (id: string) =>
    (await (await appFile(DUELS[`../strategy/data/preflop/${id}.json`])).json()) as PreflopSolution;
  return new Study(team, library(tableFiles(base), duel), () => performance.now(), { breathe });
}

let study: Promise<Study> | undefined;
let queue: Promise<unknown> = Promise.resolve();

self.addEventListener('message', ({ data }: MessageEvent<StudyRequest>) => {
  if (data.type === 'annuler') cancelled.add(data.id);
  else if (data.type === 'ouvrir') {
    const started = performance.now();
    study = open(data.base, data.helpers);
    // Un échec se dit à la première question.
    void study.then(
      () => send({ type: 'pret', milliseconds: performance.now() - started }),
      () => undefined,
    );
  } else {
    const { id, situation, options } = data;
    // Une question à la fois : elles partagent les mêmes calculateurs.
    queue = queue.then(async () => {
      try {
        const ready = await study!;
        if (cancelled.has(id)) throw new Error(CANCELLED);
        running = id;
        yielded = performance.now();
        const reply = await ready.ask(situation, {
          ...options,
          onReplay: (replay) => send({ type: 'coup', id, replay }),
        });
        send({ type: 'reponse', id, reply });
      } catch (e) {
        send({ type: 'echec', id, error: e instanceof Error ? e.message : String(e) });
      }
      cancelled.delete(id);
    });
  }
});
