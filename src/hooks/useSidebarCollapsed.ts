import { useCallback, useState } from 'react';

/** Where each person's choice is kept, in this browser. */
export const sidebarCollapsedKey = (userId: string | undefined) => `refhub_sidebar_collapsed:${userId ?? 'anon'}`;

function read(userId: string | undefined): boolean {
  try {
    return localStorage.getItem(sidebarCollapsedKey(userId)) === '1';
  } catch {
    return false;
  }
}

/**
 * Whether the desktop sidebar is folded to icons. Read on the first render, not after it, so a
 * page drawn with the sidebar folded never jumps from the wide one.
 */
export function useSidebarCollapsed(userId: string | undefined) {
  const [state, setState] = useState(() => ({ userId, collapsed: read(userId) }));
  // A different person signing in on this browser gets their own choice.
  const collapsed = state.userId === userId ? state.collapsed : read(userId);
  if (state.userId !== userId) setState({ userId, collapsed });

  /** Folds (true) or unfolds (false); the same value again changes nothing. */
  const set = useCallback((next: boolean | ((current: boolean) => boolean)) => {
    setState((prev) => {
      const current = prev.userId === userId ? prev.collapsed : read(userId);
      const value = typeof next === 'function' ? next(current) : next;
      try {
        localStorage.setItem(sidebarCollapsedKey(userId), value ? '1' : '0');
      } catch {
        // Private mode and the like: it still folds, it just isn't remembered.
      }
      return { userId, collapsed: value };
    });
  }, [userId]);
  const toggle = useCallback(() => set((current) => !current), [set]);

  return { collapsed, set, toggle };
}
