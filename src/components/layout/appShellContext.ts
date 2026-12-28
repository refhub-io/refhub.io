// The app shell's actions for pages inside it (#511), apart from AppShell.tsx so that file only
// exports components.
import { createContext, useContext, useEffect, useRef } from 'react';
import type { Publication, Vault } from '@/types/database';

export type DropHandler = (publicationIds: string[], vaultId: string) => unknown;
export interface EditVaultOptions {
  /** An access request to open on the sharing tab (from a notification). */
  requestId?: string;
  /** The vault page's own list, updated when the dialog changes the vault's papers. */
  onPublicationsChange?: (next: Publication[]) => void;
}

/** What the shell's vault dialog did: saved (or created) a vault, updated it (sharing, papers), deleted or archived it. */
export type VaultChange = 'saved' | 'updated' | 'deleted' | 'archived';
export type VaultsChangedListener = (vault: Vault, change: VaultChange) => void;

export interface AppShellApi {
  isMobileMenuOpen: boolean;
  openMobileMenu: () => void;
  openCreateVault: () => void;
  openEditVault: (vault: Vault, options?: EditVaultOptions) => void;
  /** Called after the shell's dialog changes a vault; returns a function that stops listening. */
  onVaultsChanged: (listener: VaultsChangedListener) => () => void;
  setDropHandler: (handler: DropHandler | null) => void;
}

export const AppShellContext = createContext<AppShellApi | null>(null);

/** The shell's actions for a page inside it. */
export function useAppShell(): AppShellApi {
  const api = useContext(AppShellContext);
  if (!api) throw new Error('useAppShell is only available inside <AppShell>');
  return api;
}

/** Registers what dropping papers on a sidebar vault does on this page (Dashboard, VaultDetail). */
export function useShellDropHandler(handler: DropHandler) {
  const { setDropHandler } = useAppShell();
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    setDropHandler((ids, vaultId) => latest.current(ids, vaultId));
    return () => setDropHandler(null);
  }, [setDropHandler]);
}

