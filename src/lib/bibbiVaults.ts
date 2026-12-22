// Which vaults bibbi can be about for the signed-in user (refhub-io/refhub.io#447): their own, and
// vaults shared with them whose owner switched on `bibbi_allowed`. The API checks the same rule.
import type { Vault } from '@/types/database';

export interface BibbiVault {
  id: string;
  name: string;
  /** Shared with the user rather than theirs. */
  shared: boolean;
}

/** Owned vaults first, then shared ones that allow bibbi; archived vaults left out. */
export function bibbiVaults(owned: Vault[], shared: Vault[]): BibbiVault[] {
  return [
    ...owned.filter((v) => !v.archived_at).map((v) => ({ id: v.id, name: v.name, shared: false })),
    ...shared.filter((v) => v.bibbi_allowed && !v.archived_at).map((v) => ({ id: v.id, name: v.name, shared: true })),
  ];
}

/** Whether the vault page offers "ask bibbi": always to the owner, to a member when the owner allows it. */
export function canAskBibbi(isOwner: boolean, vault: Pick<Vault, 'bibbi_allowed'> | null, role: string | null): boolean {
  if (isOwner) return true;
  return Boolean(vault?.bibbi_allowed) && (role === 'viewer' || role === 'editor');
}

/**
 * Vaults other members use too: shared with the user, or their own shared with specific people. A
 * paper's star and reading status live on the vault's copy, so changing them there changes them for
 * every member. Public visitors never see star or status, so a public vault doesn't count (one that
 * also has members is missed: the vault list doesn't say who is shared in).
 */
export function sharedVaultIds(owned: Vault[], shared: Vault[]): Set<string> {
  return new Set([...owned.filter((v) => v.visibility === 'protected').map((v) => v.id), ...shared.map((v) => v.id)]);
}
