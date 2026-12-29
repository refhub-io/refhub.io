/**
 * Global keyboard shortcut configuration.
 *
 * Edit this file to remap any keybinding in the app.
 * Each context group contains named shortcuts with their key combo(s) and a
 * human-readable description shown in the help overlay.
 *
 * Combo syntax:
 *   - Modifier keys: Ctrl, Alt, Shift, Meta (or Cmd/⌘ — normalised cross-platform)
 *   - Join with `+`: "Ctrl+S", "Meta+K"
 *   - Single keys: "j", "?", "Enter", "Space", "Escape"
 *   - Alternatives separated by " / ": "j / ↓" (display-only, first is canonical)
 */

export interface ShortcutConfig {
  /** The key combo string (e.g. "Ctrl+S"). For display alternatives use " / ". */
  combo: string;
  /** Description shown in help overlay. */
  description: string;
}

export interface ContextShortcuts {
  [shortcutName: string]: ShortcutConfig;
}

export interface KbdConfig {
  global: ContextShortcuts;
  'publication-list': ContextShortcuts;
  inbox: ContextShortcuts;
  dialog: ContextShortcuts;
  editor: ContextShortcuts;
  export: ContextShortcuts;
  'bibbi-chat': ContextShortcuts;
}

const kbdConfig: KbdConfig = {
  // ─── Global ──────────────────────────────────────────────────────────────
  global: {
    quickSearch: {
      combo: 'Meta+K',
      description: 'Focus search',
    },
    helpOverlay: {
      combo: '?',
      description: 'Keyboard shortcuts',
    },
    escape: {
      combo: 'Escape',
      description: 'Close / clear selection',
    },
    vaultJump: {
      combo: '1 \u2025 9',
      description: 'Jump to vault by number',
    },    vaultSettings: {
      combo: 'o',
      description: 'Open vault settings',
    },
    foldSidebar: {
      combo: '[',
      description: 'Fold the sidebar to icons',
    },
    unfoldSidebar: {
      combo: ']',
      description: 'Unfold the sidebar',
    },
  },

  // ─── Publication List ────────────────────────────────────────────────────
  'publication-list': {
    // Navigation
    moveDown: {
      combo: 'j / ↓',
      description: 'Next publication',
    },
    moveUp: {
      combo: 'k / ↑',
      description: 'Previous publication',
    },
    jumpFirst: {
      combo: 'g g / Home',
      description: 'Jump to first item',
    },
    jumpLast: {
      combo: 'G / End',
      description: 'Jump to last item',
    },
    open: {
      combo: 'Enter',
      description: 'Open publication',
    },
    // View
    toggleView: {
      combo: 'v',
      description: 'Toggle card/table view',
    },
    // Selection
    toggleSelect: {
      combo: 'Space',
      description: 'Toggle selection',
    },
    rangeSelect: {
      combo: 'Shift+Space',
      description: 'Range select',
    },
    rangeSelectDown: {
      combo: 'Shift+↓ / Shift+J',
      description: 'Range select down',
    },
    rangeSelectUp: {
      combo: 'Shift+↑ / Shift+K',
      description: 'Range select up',
    },
    selectAll: {
      combo: 'Ctrl+A',
      description: 'Select all',
    },
    deselectAll: {
      combo: 'Ctrl+D',
      description: 'Deselect all',
    },
    // Popups
    filterPopup: {
      combo: 'f',
      description: 'Show filter popup',
    },
    sortPopup: {
      combo: 's',
      description: 'Show sort popup',
    },
    propertiesPopup: {
      combo: 'p',
      description: 'Show properties popup',
    },
    // Vault tools (in a vault)
    vaultAnalytics: {
      combo: 'a',
      description: 'Open vault analytics',
    },
    manageTags: {
      combo: 't',
      description: 'Manage tags',
    },
    findDuplicates: {
      combo: 'd',
      description: 'Find duplicates',
    },
    // Actions
    expandVault: {
      combo: 'e',
      description: 'Expand the vault (from the selected papers, if any)',
    },
    export: {
      combo: 'Ctrl+E',
      description: 'Export selected',
    },
    delete: {
      combo: 'Delete',
      description: 'Delete selected',
    },
  },

  // ─── Inbox ──────────────────────────────────────────────────────────────
  inbox: {
    toggleView: {
      combo: 'v',
      description: 'Toggle card/list view',
    },
    moveDown: {
      combo: 'j',
      description: 'Next item',
    },
    moveUp: {
      combo: 'k',
      description: 'Previous item',
    },
    accept: {
      combo: 'a',
      description: 'Accept focused item',
    },
    reject: {
      combo: 'x',
      description: 'Reject focused item',
    },
    merge: {
      combo: 'm',
      description: 'Merge focused item with detected duplicate',
    },
    postpone: {
      combo: 's',
      description: 'Postpone focused item',
    },
    toggleAbstract: {
      combo: 'e',
      description: "Show or hide the focused item's abstract",
    },
  },

  // ─── Dialogs / Modals ───────────────────────────────────────────────────
  dialog: {
    close: {
      combo: 'Escape',
      description: 'Close dialog',
    },
    save: {
      combo: 'Ctrl+S',
      description: 'Save changes',
    },
    nextField: {
      combo: 'Tab',
      description: 'Next field',
    },
    prevField: {
      combo: 'Shift+Tab',
      description: 'Previous field',
    },
  },

  // ─── Notes Editor ───────────────────────────────────────────────────────
  editor: {
    save: {
      combo: 'Ctrl+S',
      description: 'Save notes',
    },
    exitFullscreen: {
      combo: 'Escape',
      description: 'Exit fullscreen',
    },
  },

  // ─── Export ─────────────────────────────────────────────────────────────
  export: {
    openExport: {
      combo: 'Ctrl+E',
      description: 'Open export dialog',
    },
  },
  // ─── bibbi chat (refhub.io#447) ─────────────────────────────────────────
  'bibbi-chat': {
    send: { combo: 'Enter', description: 'Send to bibbi' },
    newline: { combo: 'Shift+Enter', description: 'New line' },
    stop: { combo: 'Escape', description: 'Stop bibbi' },
  },
};

export default kbdConfig;

// ─── Helper utilities ────────────────────────────────────────────────────────

type ContextName = keyof KbdConfig;

/**
 * Look up a shortcut config by context and name.
 *
 * ```ts
 * const combo = getShortcut('dialog', 'save').combo; // "Ctrl+S"
 * ```
 */
export function getShortcut<C extends ContextName>(
  context: C,
  name: keyof KbdConfig[C],
): ShortcutConfig {
  const ctx = kbdConfig[context] as ContextShortcuts;
  const shortcut = ctx[name as string];
  if (!shortcut) {
    throw new Error(`Unknown shortcut: ${context}.${String(name)}`);
  }
  return shortcut;
}
