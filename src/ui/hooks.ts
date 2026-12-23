import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { onChange } from '../storage/db.ts';

export interface Loaded<T> {
  data?: T;
  error?: string;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Lit des données locales et les relit après chaque modification. `key` identifie la requête. */
export function useData<T>(key: string, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<Loaded<T> & { key: string }>({ key });
  const loader = useRef(load);
  useEffect(() => {
    loader.current = load;
  });
  useEffect(() => {
    let alive = true;
    const run = () => {
      loader.current().then(
        (data) => alive && setState({ key, data }),
        (e: unknown) => alive && setState({ key, error: message(e) }),
      );
    };
    run();
    const stop = onChange(run);
    return () => {
      alive = false;
      stop();
    };
  }, [key]);
  return state.key === key ? state : {};
}

/** Calcul asynchrone relancé quand `key` change. null : rien à calculer. */
export function useAsync<T>(key: string | null, run: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<Loaded<T> & { key: string | null }>({ key: null });
  const runner = useRef(run);
  useEffect(() => {
    runner.current = run;
  });
  useEffect(() => {
    if (key === null) return;
    let alive = true;
    runner.current().then(
      (data) => alive && setState({ key, data }),
      (e: unknown) => alive && setState({ key, error: message(e) }),
    );
    return () => {
      alive = false;
    };
  }, [key]);
  return state.key === key ? state : {};
}

/** Raccourcis clavier globaux, inactifs pendant la saisie. */
export function useKeys(handler: (key: string, event: KeyboardEvent) => void): void {
  // Avant l'affichage : une touche frappée dès l'apparition de l'écran ne doit pas se perdre.
  const current = useRef(handler);
  useLayoutEffect(() => {
    current.current = handler;
  });
  useLayoutEffect(() => {
    const listen = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, dialog'))
        return;
      current.current(e.key, e);
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
}
