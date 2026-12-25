/** Mémoire des pages ouvertes par le script en cours. Linux et Chromium seulement. */
import { readdirSync, readFileSync } from 'node:fs';

/** Processus de rendu lancés par ce script. */
export function renderers(): number[] {
  const parents = new Map<number, number>();
  for (const pid of readdirSync('/proc').filter((p) => /^\d+$/.test(p)))
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      parents.set(Number(pid), Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]));
    } catch {
      // Un processus qui vient de finir.
    }
  const mine = (pid: number): boolean =>
    pid === process.pid || (parents.has(pid) && mine(parents.get(pid)!));
  return [...parents.keys()].filter(
    (pid) => mine(pid) && readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('--type=renderer'),
  );
}
/** Mémoire propre de ces processus, en Mo. */
export const memory = () =>
  renderers().reduce(
    (sum, pid) =>
      sum +
      Number(
        /^Private_Dirty:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))![1],
      ) /
        1024,
    0,
  );
