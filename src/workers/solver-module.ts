/** Appels au module WebAssembly du solveur. Le format des tampons est décrit dans solver/src/wasm.rs. */

export type SolverCall =
  | 'create'
  | 'hands'
  | 'open_trunk'
  | 'open_branch'
  | 'lock'
  | 'pass_start'
  | 'pass_respond'
  | 'pass_finish'
  | 'keep_values'
  | 'look_at_trunk'
  | 'look_at_branch'
  | 'equities'
  | 'replay_table'
  | 'table_odds'
  | 'street_open'
  | 'street_step'
  | 'street_look';

/** Appels qui rendent 0 quand la demande est impossible, avec un message. */
const CHECKED: ReadonlySet<SolverCall> = new Set([
  'create',
  'replay_table',
  'table_odds',
  'street_open',
  'street_step',
  'street_look',
]);

interface Memory {
  memory: WebAssembly.Memory;
  input: (length: number) => number;
  output: () => number;
  output_len: () => number;
  error: () => number;
  error_len: () => number;
}
export type SolverModule = Memory & Record<SolverCall, (...args: number[]) => number | undefined>;

export interface SolverRequest {
  id: number;
  name: SolverCall;
  args: number[];
  input?: Float32Array | undefined;
}
export type SolverResponse =
  { id: number; value: number; output: Float32Array<ArrayBuffer> } | { id: number; error: string };

export async function load(bytes: BufferSource): Promise<SolverModule> {
  const { instance } = await WebAssembly.instantiate(bytes);
  return instance.exports as unknown as SolverModule;
}

export function call(
  m: SolverModule,
  name: SolverCall,
  args: number[],
  input?: Float32Array,
): { value: number; output: Float32Array<ArrayBuffer> } {
  try {
    if (input) {
      const at = m.input(input.length);
      new Float32Array(m.memory.buffer, at, input.length).set(input);
    }
    const value = Number(m[name](...args) ?? 0);
    if (CHECKED.has(name) && !value) {
      const text = new Uint8Array(m.memory.buffer, m.error(), m.error_len());
      throw new Error(new TextDecoder().decode(text));
    }
    // Copie : le tampon du module sert à l'appel suivant.
    return { value, output: new Float32Array(m.memory.buffer, m.output(), m.output_len()).slice() };
  } catch (e) {
    if (!(e instanceof WebAssembly.RuntimeError)) throw e;
    throw new Error(
      'Le calcul a échoué, sans doute faute de mémoire. Retirez des tailles de mise.',
      {
        cause: e,
      },
    );
  }
}
