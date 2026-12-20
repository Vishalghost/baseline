// Thin, failure-proof wrappers around localStorage. Storage can be missing (private mode, SSR, a
// locked-down browser) or full, so nothing here ever throws: callers get a result they can act on
// and fall back to memory.

export type WriteResult = 'ok' | 'quota' | 'unavailable';

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The stored string, or null when missing or storage is unavailable. */
export function readStored(key: string): { value: string | null; available: boolean } {
  const s = store();
  if (!s) return { value: null, available: false };
  try {
    return { value: s.getItem(key), available: true };
  } catch {
    return { value: null, available: false };
  }
}

function isQuotaError(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const code = (e as { code?: number }).code;
  return e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014;
}

export function writeStored(key: string, value: string): WriteResult {
  const s = store();
  if (!s) return 'unavailable';
  try {
    s.setItem(key, value);
    return 'ok';
  } catch (e) {
    return isQuotaError(e) ? 'quota' : 'unavailable';
  }
}

export function removeStored(key: string): void {
  try {
    store()?.removeItem(key);
  } catch {
    /* nothing to do */
  }
}

/**
 * Calls `cb` when another tab changes (or clears) `key`. The browser never fires `storage` in the
 * tab that wrote, so a tab cannot loop on its own writes. Returns an unsubscribe function; a no-op
 * outside a browser.
 */
export function onStorageChange(key: string, cb: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return () => undefined;
  const handler = (e: StorageEvent) => {
    if (e.key === null || e.key === key) cb();
  };
  window.addEventListener('storage', handler);
  return () => window.removeEventListener('storage', handler);
}
