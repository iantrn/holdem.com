/** Appels au module WebAssembly des puzzles. Voir solver/src/puzzle_wasm.rs. */
interface Exports {
  memory: WebAssembly.Memory;
  puzzle_input: (length: number) => number;
  puzzle_output: () => number;
  puzzle_output_len: () => number;
  puzzle_version: () => number;
  puzzle_flops: (line: number) => number;
  puzzle_preflop: () => number;
  puzzle_open: (scene: number, seed: number) => number;
  puzzle_step: () => number;
}

/** Pourquoi une graine n'a pas donné de puzzle, voir solver/src/puzzle/grade.rs. */
export type Reject = 1 | 2 | 3 | 4 | 5;
export const MISSING_TABLE: Reject = 5;

export interface PuzzleModule {
  version: number;
  /** Mémoire du module, en octets. */
  memory: () => number;
  /** Table d'après le flop, par rang dans `AFTER_TABLES`. */
  flops: (line: number, bytes: Uint8Array) => boolean;
  preflop: (bytes: Uint8Array) => boolean;
  /** Texte de la première situation, ou cause du rejet. */
  open: (scene: number, seed: number) => string | Reject;
  /** Texte de la situation après ces actions du joueur. `null` : actions impossibles. */
  step: (path: readonly number[]) => string | null;
}

export async function loadPuzzles(bytes: BufferSource): Promise<PuzzleModule> {
  const { instance } = await WebAssembly.instantiate(bytes);
  const m = instance.exports as unknown as Exports;
  const write = (data: ArrayLike<number>) => {
    const at = m.puzzle_input(data.length);
    new Uint8Array(m.memory.buffer, at, data.length).set(data);
  };
  const read = () =>
    new TextDecoder().decode(
      new Uint8Array(m.memory.buffer, m.puzzle_output(), m.puzzle_output_len()),
    );
  return {
    version: m.puzzle_version(),
    memory: () => m.memory.buffer.byteLength,
    flops: (line, data) => {
      write(data);
      return m.puzzle_flops(line) !== 0;
    },
    preflop: (data) => {
      write(data);
      return m.puzzle_preflop() !== 0;
    },
    open: (scene, seed) => {
      const reject = m.puzzle_open(scene, seed);
      return reject === 0 ? read() : (reject as Reject);
    },
    step: (path) => {
      write(path);
      return m.puzzle_step() !== 0 ? read() : null;
    },
  };
}
