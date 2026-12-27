import { useCallback, useEffect, useRef, useState } from 'react';

const MAX = 4000;
const storageKey = (key: string) => `refhub_height:${key}`;
/** The remembered height, or null when there's none (a first visit) or it isn't a sane one. */
const read = (key: string): number | null => {
  try {
    const value = Number(localStorage.getItem(storageKey(key)));
    return Number.isFinite(value) && value > 0 && value <= MAX ? value : null;
  } catch { return null; }
};

/**
 * How tall a list was last time it loaded, to hold that space while it loads again, so what
 * comes after it doesn't move when it arrives (the sidebar's vaults). Attach `ref` to the loaded
 * list; once `ready`, its height is remembered under `key` (make it per user). `remembered` is
 * false on a first visit: the fallback is only a guess then, so hold back what comes after the list.
 */
export function useRememberedHeight(key: string, ready: boolean, fallback: number) {
  const [stored] = useState(() => read(key));
  const node = useRef<HTMLElement | null>(null);
  const ref = useCallback((el: HTMLElement | null) => { node.current = el; }, []);
  useEffect(() => {
    const h = node.current?.offsetHeight;
    if (!ready || !h || h > MAX) return;
    try { localStorage.setItem(storageKey(key), String(h)); } catch { /* private mode: only this visit loses it */ }
  });
  return { height: stored ?? fallback, remembered: stored !== null, ref };
}
