import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { storageStatus, subscribe } from './api';
import { ForbiddenError, NotFoundError } from './errors';
import type { AsyncState } from './useAsync';

interface Settled<T> {
  key: string;
  attempt: number;
  result: { ok: true; data: T } | { ok: false; error: Error };
}

/**
 * Like `useAsync`, but the data stays current: `fn` runs again whenever the api reports a change, made in
 * this tab or in another one. A refresh never flips the screen back to loading, and a failed refresh keeps
 * what is already on screen, unless the item is gone or no longer allowed.
 * `fn` must read only what `key` describes.
 */
export function useLive<T>(fn: () => Promise<T>, key: string) {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    let live = true;
    // Only the newest request may write, so a slow older answer never overwrites a fresher one.
    let latest = 0;
    const load = () => {
      const mine = ++latest;
      fnRef.current().then(
        (data) => live && mine === latest && setSettled({ key, attempt, result: { ok: true, data } }),
        (e: unknown) =>
          live &&
          mine === latest &&
          setSettled((prev) =>
            // A transient failure keeps the old data; "gone" or "not allowed" is the truth and must show.
            prev && prev.key === key && prev.result.ok && !(e instanceof NotFoundError || e instanceof ForbiddenError)
              ? prev
              : { key, attempt, result: { ok: false, error: e instanceof Error ? e : new Error(String(e)) } },
          ),
      );
    };
    load();
    const unsubscribe = subscribe(load);
    return () => {
      live = false;
      unsubscribe();
    };
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);

  let state: AsyncState<T> = { status: 'loading' };
  if (settled && settled.key === key) {
    state = settled.result.ok ? { status: 'ready', data: settled.result.data } : { status: 'error', error: settled.result.error };
  }
  return { state, retry };
}

/** 'saved' when the browser keeps the demo data, 'memory-only' when it would vanish on reload. Re-renders on change. */
export function useStorageStatus(): 'saved' | 'memory-only' {
  return useSyncExternalStore(subscribe, storageStatus, storageStatus);
}

/** The current time, refreshed every `everyMs`, so "3 minutes ago" keeps moving. */
export function useNow(everyMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}
