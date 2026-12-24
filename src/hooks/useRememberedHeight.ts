import { useCallback, useEffect, useRef, useState } from 'react';

const MAX = 4000;
const storageKey = (key: string) => `refhub_height:${key}`;
const read = (key: string, fallback: number) => {
  try {
    const value = Number(localStorage.getItem(storageKey(key)));
    return Number.isFinite(value) && value > 0 && value <= MAX ? value : fallback;
  } catch { return fallback; }
};

/**
 * How tall a list was last time it loaded, to hold that space while it loads again, so what
 * comes after it doesn't move when it arrives (the sidebar's vaults). Attach `ref` to the loaded
 * list; once `ready`, its height is remembered under `key` (make it per user).
 */
export function useRememberedHeight(key: string, ready: boolean, fallback: number) {
  const [height] = useState(() => read(key, fallback));
  const node = useRef<HTMLElement | null>(null);
  const ref = useCallback((el: HTMLElement | null) => { node.current = el; }, []);
  useEffect(() => {
    const h = node.current?.offsetHeight;
    if (!ready || !h || h > MAX) return;
    try { localStorage.setItem(storageKey(key), String(h)); } catch { /* private mode: only this visit loses it */ }
  });
  return { height, ref };
}
