import type { SupabaseClient } from '@supabase/supabase-js';
import type { Publication, PublicationTag } from '@/types/database';
import type { RawVaultPublicationRow } from './publicationAggregate';
import { fromJson } from '@/lib/json';

// Paper writes, each one transaction in the database (supabase/migrations/20261129000000_atomic_paper_writes.sql).
// They used to be separate writes from the browser, the later ones not waited for, so a failure
// halfway left partial rows or disagreeing copies without anyone finding out (#260). Each of
// these throws the database's error.
//
// An edit's bibliographic fields sync to the paper's canonical record and its other copies when
// it's made by the paper's owner or an editor of one of the owner's vaults holding it, and never
// from or into a forked vault. Fields the database doesn't take are ignored.

type Patch = Partial<Publication> | Record<string, unknown>;

/** Edits a vault's copy of a paper. Returns the copy as saved. */
export async function updateVaultPublication(supabase: SupabaseClient, vaultPublicationId: string, patch: Patch): Promise<RawVaultPublicationRow> {
  const { data, error } = await supabase.rpc('update_vault_publication', { p_vault_publication_id: vaultPublicationId, p_patch: patch });
  if (error) throw error;
  return fromJson<RawVaultPublicationRow>(data);
}

/** Edits one of your canonical papers. Returns it as saved. */
export async function updatePublication(supabase: SupabaseClient, publicationId: string, patch: Patch): Promise<Publication> {
  const { data, error } = await supabase.rpc('update_publication', { p_publication_id: publicationId, p_patch: patch });
  if (error) throw error;
  return fromJson<Publication>(data);
}

/** Creates a paper in a vault, with its canonical record and tag links. Returns the copy and its links. */
export async function createVaultPublication(
  supabase: SupabaseClient,
  vaultId: string,
  data: Patch,
  tagIds: string[] = [],
): Promise<{ publication: RawVaultPublicationRow; publication_tags: PublicationTag[] }> {
  const { data: created, error } = await supabase.rpc('create_vault_publication', { p_vault_id: vaultId, p_data: data, p_tag_ids: tagIds });
  if (error) throw error;
  return fromJson<{ publication: RawVaultPublicationRow; publication_tags: PublicationTag[] }>(created);
}

/**
 * Adds a paper found by cascading citation expansion with its citation links, in one database call:
 * `cites` are vault papers it cites, `citedBy` vault papers citing it (all in the same vault).
 */
export async function addVaultPaperWithCitations(
  supabase: SupabaseClient,
  vaultId: string,
  data: Patch,
  { cites, citedBy }: { cites: string[]; citedBy: string[] },
): Promise<{ publication: RawVaultPublicationRow; relationsAdded: number }> {
  const { data: created, error } = await supabase.rpc('add_vault_paper_with_citations', {
    p_vault_id: vaultId, p_data: data, p_cites: cites, p_cited_by: citedBy,
  });
  if (error) throw error;
  const result = fromJson<{ publication: RawVaultPublicationRow; relations_added: number }>(created);
  return { publication: result.publication, relationsAdded: result.relations_added ?? 0 };
}

/** Whose paper a copy in your own vault follows, if anyone's (#298): edits reach it both ways. */
export interface PaperSyncSource {
  synced: boolean;
  owner: { display_name: string | null; username: string | null } | null;
}

export async function fetchPaperSyncSource(supabase: SupabaseClient, vaultPublicationId: string): Promise<PaperSyncSource> {
  const { data, error } = await supabase.rpc('vault_publication_sync_source', { p_vault_publication_id: vaultPublicationId });
  if (error) throw error;
  const raw = fromJson<PaperSyncSource | null>(data);
  return { synced: raw?.synced ?? false, owner: raw?.owner ?? null };
}

/**
 * Detach a synced copy into a paper of your own (#298): its own library record, so nothing syncs
 * in either direction afterwards. Returns the copy as saved, with detached_at set.
 */
export async function detachVaultPublication(supabase: SupabaseClient, vaultPublicationId: string): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.rpc('detach_vault_publication', { p_vault_publication_id: vaultPublicationId });
  if (error) throw error;
  return data as Record<string, unknown>;
}
