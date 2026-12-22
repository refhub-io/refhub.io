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

export interface VaultAudience {
  name: string;
  /** Other members use it too: shared with the user, or their own shared with specific people. */
  members: boolean;
}

/**
 * Each of the user's vaults by id, with whether other members use it. What bibbi changes there
 * (notes, tags, links, star and status) is seen by every member. Public vaults are left out by
 * choice: the public page hides notes, star and status, though the database still lets anyone read
 * them for a public vault. An own public vault that also has members is missed, since the vault list
 * doesn't say who is shared in.
 */
export function vaultAudiences(owned: Vault[], shared: Vault[]): Map<string, VaultAudience> {
  return new Map([
    ...owned.map((v) => [v.id, { name: v.name, members: v.visibility === 'protected' }] as const),
    ...shared.map((v) => [v.id, { name: v.name, members: true }] as const),
  ]);
}
