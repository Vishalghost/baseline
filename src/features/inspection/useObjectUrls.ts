import { useEffect, useState } from 'react';

/**
 * Object URLs for a list of blobs. Callers should pass a memoised array: the URLs are created
 * when the array changes and every one of them is revoked on change and on unmount.
 * Where `URL.createObjectURL` does not exist (jsdom) the URLs are empty strings.
 */
export function useObjectUrls(blobs: readonly Blob[]): string[] {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const canMake = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
    const made = blobs.map((b) => (canMake ? URL.createObjectURL(b) : ''));
    // Object URLs are an external resource that must be created here and revoked in the cleanup.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrls(made);
    return () => {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        for (const u of made) if (u) URL.revokeObjectURL(u);
      }
    };
  }, [blobs]);
  // Until the effect has run for the current blobs, do not hand out URLs for another list.
  return urls.length === blobs.length ? urls : blobs.map(() => '');
}
