import { useCallback, useEffect, useRef, useState } from 'react';

export type AsyncState<T> =
  | { status: 'loading' }
  | { status: 'error'; error: Error }
  | { status: 'ready'; data: T };

interface Settled<T> {
  attempt: number;
  key: string;
  result: { ok: true; data: T } | { ok: false; error: Error };
}

/** Runs `fn` on mount and whenever `key` changes; `retry` reruns it. */
export function useAsync<T>(fn: () => Promise<T>, key: string) {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);

  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    let live = true;
    fnRef.current().then(
      (data) => live && setSettled({ attempt, key, result: { ok: true, data } }),
      (e: unknown) =>
        live &&
        setSettled({
          key,
          attempt,
          result: { ok: false, error: e instanceof Error ? e : new Error(String(e)) },
        }),
    );
    return () => {
      live = false;
    };
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);

  let state: AsyncState<T> = { status: 'loading' };
  if (settled && settled.attempt === attempt && settled.key === key) {
    state = settled.result.ok
      ? { status: 'ready', data: settled.result.data }
      : { status: 'error', error: settled.result.error };
  }
  return { state, retry };
}
