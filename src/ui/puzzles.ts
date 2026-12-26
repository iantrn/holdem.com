import {
  puzzleKey,
  RANKED,
  readPuzzle,
  SCENES,
  sceneRank,
  type PuzzleRef,
  type PuzzleStep,
  type SceneId,
  type Side,
} from '../strategy/puzzle.ts';
import { dailySeeds, sideOf, type Choice } from '../training/puzzles.ts';
import { MISSING_TABLE } from '../workers/puzzle-module.ts';
import type { PuzzleReply, PuzzleRequest } from '../workers/puzzle-messages.ts';

/**
 * Puzzles prêts d'avance. Trois workers : un pour ce qui se lit dans une table (préflop et flops), un pour
 * les turns et rivières à résoudre, un pour la main en cours. Le deuxième attend que le troisième soit libre.
 */

/** Une situation, ou `null` si la graine n'en donne pas. `retry` : sa table n'est pas encore là. */
export type Drawn = { step: PuzzleStep } | { reject: number };
export interface Lane {
  ask: (scene: number, seed: number, path: readonly number[], whole?: boolean) => Promise<Drawn>;
  /** Prêt à répondre, avec la version des puzzles. */
  ready: Promise<string>;
  /** Appelé quand une table de plus est lisible. */
  onTable: (f: () => void) => void;
  /** Appelé si aucune table de flops ne peut se lire. */
  onNoFlops: (f: (e: Error) => void) => void;
  close: () => void;
}

export function openLane(flops: boolean): Lane {
  const worker = new Worker(new URL('../workers/puzzle.worker.ts', import.meta.url), {
    type: 'module',
  });
  const waiting = new Map<number, { done: (d: Drawn) => void; fail: (e: Error) => void }>();
  const listeners: (() => void)[] = [];
  const losers: ((e: Error) => void)[] = [];
  let next = 1;
  let broken: Error | null = null;
  let setReady: (version: string) => void;
  let setBroken: (e: Error) => void;
  const ready = new Promise<string>((done, fail) => {
    setReady = done;
    setBroken = fail;
  });
  ready.catch(() => undefined);
  const fall = (e: Error) => {
    broken = e;
    setBroken(e);
    waiting.forEach((w) => w.fail(e));
    waiting.clear();
  };
  worker.addEventListener('message', ({ data }: MessageEvent<PuzzleReply>) => {
    if (data.type === 'pret') return setReady(data.version);
    if (data.type === 'ligne') return listeners.forEach((f) => f());
    if (data.type === 'sans-flops') return losers.forEach((f) => f(new Error(data.error)));
    if (data.type === 'panne') return fall(new Error(data.error));
    const w = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.type === 'puzzle') w?.done({ step: readPuzzle(data.text) });
    else if (data.type === 'rejet') w?.done({ reject: data.reason });
    else w?.fail(new Error(data.error));
  });
  worker.addEventListener('error', () => fall(new Error('Le calcul a échoué.')));
  const post = (m: PuzzleRequest) => worker.postMessage(m);
  post({ type: 'ouvrir', base: document.baseURI, flops });
  return {
    ready,
    onTable: (f) => listeners.push(f),
    onNoFlops: (f) => losers.push(f),
    ask: (scene, seed, path, whole) =>
      new Promise((done, fail) => {
        if (broken) return fail(broken);
        const id = next++;
        waiting.set(id, { done, fail });
        post({ type: 'poser', id, scene, seed, path, whole });
      }),
    close: () => worker.terminate(),
  };
}

/** Un puzzle précis, table comprise. `null` si la graine n'en donne pas. */
const draw = async (lane: Lane, { scene, seed }: PuzzleRef): Promise<PuzzleStep | null> => {
  const d = await lane.ask(sceneRank(scene), seed, [], true);
  return 'step' in d ? d.step : null;
};

/** Familles de puzzles prêts : lus dans une table avant le flop, au flop, ou résolus au moment. */
type Family = 'preflop' | 'flop' | 'calcul';
/** Au moins trois de chaque côté. Lire une table coûte peu : la réserve de flops tient quand on enchaîne sans réfléchir. */
export const TARGET: Record<Family, number> = { preflop: 6, flop: 8, calcul: 6 };
const TABLE_ONLY: readonly SceneId[] = [
  'cbet',
  'defense-cbet',
  'check-raise',
  'face-check-raise',
  'trois',
];
export const familyOf = (id: SceneId): Family => {
  if (SCENES[sceneRank(id)].side === 'preflop') return 'preflop';
  return TABLE_ONLY.includes(id) ? 'flop' : 'calcul';
};
/** Puzzles récents qu'on ne repose pas. */
const RECENT = 80;

export type Want = Side | SceneId;
interface Stock {
  /** Scénarios où puiser. */
  scenes: SceneId[];
  family: Family;
  size: number;
  ready: PuzzleStep[];
}

export class Reserve {
  private stocks = new Map<string, Stock>();
  /** Scénarios sans aucun puzzle dans cette version. */
  readonly masked = new Set<SceneId>();
  private recent: string[] = [];
  private running = { quick: false, slow: false };
  private hungry: (() => void)[] = [];
  private failure: Error | null = null;
  /** Postflop seulement : aucune table de flops. */
  private noFlops: Error | null = null;
  private setFull!: () => void;
  /** Tenue la première fois que les calculs longs n'ont plus rien à préparer. */
  readonly full = new Promise<void>((done) => (this.setFull = done));
  private quick: Lane;
  private slow: Lane;
  /** Vrai quand la main en cours n'attend aucun calcul. */
  private idle: () => boolean;
  private random: () => number;

  constructor(lanes: { quick: Lane; slow: Lane }, idle: () => boolean, random: () => number) {
    this.quick = lanes.quick;
    this.slow = lanes.slow;
    this.idle = idle;
    this.random = random;
    for (const family of ['preflop', 'flop', 'calcul'] as const)
      this.stocks.set(family, {
        family,
        scenes: RANKED.map((s) => s.id).filter((id) => familyOf(id) === family),
        size: TARGET[family],
        ready: [],
      });
    for (const lane of [this.quick, this.slow]) {
      lane.onTable(() => this.fill());
      lane.onNoFlops((e) => {
        this.noFlops = e;
        this.wake();
      });
      lane.ready.then(
        () => this.fill(),
        (e: Error) => this.fail(e),
      );
    }
  }

  private fail(e: Error): void {
    this.failure = e;
    this.wake();
  }
  private wake(): void {
    const list = this.hungry;
    this.hungry = [];
    list.forEach((f) => f());
  }

  count(side: Side): number {
    const of = (name: string) => this.stocks.get(name)!.ready.length;
    return side === 'preflop' ? of('preflop') : of('flop') + of('calcul');
  }

  /** Prépare aussi un scénario précis, pour l'entraînement par concept. `null` : plus aucun. */
  focus(scene: SceneId | null): void {
    for (const name of [...this.stocks.keys()])
      if (name.startsWith('=') && name !== `=${scene}`) this.stocks.delete(name);
    if (scene && !this.stocks.has(`=${scene}`))
      this.stocks.set(`=${scene}`, {
        family: familyOf(scene),
        scenes: [scene],
        size: 3,
        ready: [],
      });
    this.fill();
  }

  private pull(want: Want): PuzzleStep | undefined {
    let names: string[];
    if (want === 'preflop') names = ['preflop'];
    else if (want === 'postflop')
      // Un flop sur trois, comme sa part des scénarios. S'il manque l'un, l'autre sert.
      names = this.random() < 1 / 3 ? ['flop', 'calcul'] : ['calcul', 'flop'];
    else names = [`=${want}`];
    for (const name of names) {
      const step = this.stocks.get(name)?.ready.shift();
      if (step) return step;
    }
    return undefined;
  }

  /** Un puzzle prêt, tout de suite si la réserve en a un. */
  async take(want: Want): Promise<PuzzleStep> {
    if (want !== 'preflop' && want !== 'postflop') this.focus(want);
    for (;;) {
      const step = this.pull(want);
      this.fill();
      if (step) return step;
      if (this.failure) throw this.failure;
      const before = want === 'preflop' || (want !== 'postflop' && sideOf(want) === 'preflop');
      if (this.noFlops && !before) throw this.noFlops;
      if (want !== 'preflop' && want !== 'postflop' && this.masked.has(want))
        throw new Error('Aucun puzzle pour ce thème.');
      await new Promise<void>((done) => this.hungry.push(done));
    }
  }

  /** Relance les calculs qui manquent. */
  fill(): void {
    void this.run('quick');
    void this.run('slow');
  }

  private lacking(lane: 'quick' | 'slow'): Stock | undefined {
    const mine = [...this.stocks.values()].filter(
      (s) =>
        (s.family === 'calcul') === (lane === 'slow') &&
        s.ready.length < s.size &&
        s.scenes.some((id) => !this.masked.has(id)),
    );
    // Le plus vide d'abord ; à égalité, le thème choisi par le joueur.
    const share = (s: Stock) => s.ready.length / s.size - (s.scenes.length === 1 ? 0.01 : 0);
    return mine.sort((a, b) => share(a) - share(b))[0];
  }

  private async run(name: 'quick' | 'slow'): Promise<void> {
    if (this.running[name] || this.failure) return;
    this.running[name] = true;
    try {
      const lane = this[name];
      await lane.ready;
      let missing = 0;
      for (;;) {
        // Priorité basse : la suite de la main en cours passe avant.
        if (name === 'slow' && !this.idle()) return;
        const stock = this.lacking(name);
        if (!stock) {
          if (name === 'slow') this.setFull();
          return;
        }
        const scenes = stock.scenes.filter((id) => !this.masked.has(id));
        const scene = scenes[Math.floor(this.random() * scenes.length)];
        const drawn = await lane.ask(sceneRank(scene), Math.floor(this.random() * 2 ** 32), []);
        if ('step' in drawn) {
          missing = 0;
          const key = puzzleKey(drawn.step);
          if (this.recent.includes(key)) continue;
          this.recent = [key, ...this.recent].slice(0, RECENT);
          stock.ready.push(drawn.step);
          this.wake();
        } else if (drawn.reject === MISSING_TABLE) {
          if (stock.family === 'preflop') {
            this.masked.add(scene);
            this.wake();
          } else if (++missing > 20) return; // Reprend quand la table suivante arrive.
        }
      }
    } catch (e) {
      this.fail(e as Error);
    } finally {
      this.running[name] = false;
    }
  }
}

/** Suites du puzzle en cours, calculées pendant que le joueur réfléchit. */
export class Current {
  private known = new Map<string, Promise<PuzzleStep>>();
  private todo: { path: number[]; run: () => void }[] = [];
  private busy = 0;
  private ref: PuzzleRef | null = null;
  private lane: Lane;
  private onIdle: () => void;

  constructor(lane: Lane, onIdle: () => void) {
    this.lane = lane;
    this.onIdle = onIdle;
  }
  get idle(): boolean {
    return this.busy === 0 && this.todo.length === 0;
  }

  /** Prend un puzzle : les suites du précédent sont oubliées. */
  begin(step: PuzzleStep): void {
    this.ref = { scene: step.scene, seed: step.seed };
    this.known.clear();
    this.todo = [];
    this.prepare(step, []);
  }
  /** Calcule d'avance chaque suite possible, la solution d'abord. */
  prepare(step: PuzzleStep, path: number[]): void {
    if (!step.ask) return;
    const { best, options } = step.ask;
    for (const next of new Set([options[best].next, ...options.map((o) => o.next)]))
      this.follow([...path, next], false).catch(() => undefined);
  }

  /** Situation après les actions `path`. `urgent` : le joueur attend, elle passe devant. */
  follow(path: number[], urgent = true): Promise<PuzzleStep> {
    const key = path.join('.');
    const at = this.todo.findIndex((t) => t.path.join('.') === key);
    if (urgent && at > 0) this.todo.unshift(...this.todo.splice(at, 1));
    const found = this.known.get(key);
    if (found) return found;
    const { ref } = this;
    if (!ref) return Promise.reject(new Error('Aucun puzzle en cours.'));
    const made = new Promise<PuzzleStep>((done, fail) => {
      const run = () => {
        this.busy++;
        this.lane
          .ask(sceneRank(ref.scene), ref.seed, path, true)
          .then((d) => {
            if ('step' in d) done(d.step);
            else fail(new Error('Ce puzzle n’existe plus dans cette version.'));
          }, fail)
          .finally(() => {
            this.busy--;
            this.pump();
          });
      };
      const task = { path, run };
      if (urgent) this.todo.unshift(task);
      else this.todo.push(task);
    });
    this.known.set(key, made);
    this.pump();
    return made;
  }
  private pump(): void {
    if (this.busy) return;
    const task = this.todo.shift();
    if (task) task.run();
    else this.onIdle();
  }

  async open(ref: PuzzleRef): Promise<PuzzleStep | null> {
    this.busy++;
    try {
      return await draw(this.lane, ref);
    } finally {
      this.busy--;
      this.pump();
    }
  }
}

interface Service {
  reserve: Reserve;
  current: Current;
  version: Promise<string>;
  /** Premier puzzle valable d'un jour : le même sur tous les appareils, pour une même version. */
  daily: (day: number, choice: Choice) => Promise<PuzzleStep>;
  /** Premier coup que donnent ces graines. `key` : une par suite de graines. */
  first: (key: string, refs: Iterable<PuzzleRef>) => Promise<PuzzleStep>;
  /** Un puzzle à revoir. L'appeler d'avance le prépare. */
  open: (ref: PuzzleRef) => Promise<PuzzleStep | null>;
}
let service: Service | undefined;

/** Les trois workers et ce qui les partage. */
export function connect(
  lanes: { quick: Lane; slow: Lane; table: Lane },
  random: () => number,
): Service {
  const current = new Current(lanes.table, () => reserve.fill());
  const reserve = new Reserve(lanes, () => current.idle, random);
  const known = new Map<string, Promise<PuzzleStep | null>>();
  /** Un seul calcul par clé. Un échec ne reste pas en mémoire. */
  const once = <T extends PuzzleStep | null>(key: string, make: () => Promise<T>): Promise<T> => {
    const made = (known.get(key) as Promise<T> | undefined) ?? make();
    known.set(key, made);
    made.catch(() => known.delete(key));
    return made;
  };
  const first = (key: string, refs: Iterable<PuzzleRef>): Promise<PuzzleStep> =>
    once(key, async () => {
      for (const ref of refs) {
        const step = await draw(lanes.slow, ref);
        if (step) return step;
      }
      throw new Error('Aucun puzzle.');
    });
  const daily = (day: number, choice: Choice): Promise<PuzzleStep> =>
    first(`${day}-${choice}`, dailySeeds(day, choice));
  const open = (ref: PuzzleRef): Promise<PuzzleStep | null> =>
    once(`${ref.scene}:${ref.seed}`, () => {
      // Le worker de la main en cours peut être pris des secondes par la suite du puzzle précédent.
      if (familyOf(ref.scene) !== 'calcul') return draw(lanes.quick, ref);
      return current.idle ? current.open(ref) : draw(lanes.slow, ref);
    });
  return { reserve, current, version: lanes.quick.ready, daily, first, open };
}

/** Ouvre le service une fois par page. L'appeler d'avance remplit déjà la réserve. */
export function puzzleService(): Service {
  if (service) return service;
  const lanes = { quick: openLane(true), slow: openLane(true), table: openLane(true) };
  const made = connect(lanes, () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32);
  service = made;
  // En cas d'échec, l'écran suivant repart de zéro.
  for (const lane of Object.values(lanes))
    lane.ready.catch(() => {
      if (service === made) service = undefined;
      Object.values(lanes).forEach((l) => l.close());
    });
  return made;
}
