import { RefObject } from 'react';
import { getShortcut } from '@/config/kbd.config';
import { useHotkeys } from '@/hooks/useKeyboardNavigation';

/**
 * Binds the app's search shortcut (kbd.config global.quickSearch: Ctrl+K, or ⌘K on a Mac) to
 * focus `inputRef`. Use it on every page with a search box, with <SearchKbdHint /> in the box,
 * so the shortcut works and is shown the same way everywhere.
 */
export function useFocusSearchShortcut(inputRef: RefObject<HTMLInputElement>) {
  const { combo, description } = getShortcut('global', 'quickSearch');
  useHotkeys(
    'global',
    [
      {
        combo,
        description,
        allowInInput: true,
        handler: (event) => {
          event.preventDefault();
          inputRef.current?.focus();
          return true;
        },
      },
    ],
    [],
  );
}
