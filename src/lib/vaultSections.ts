import type { SupabaseClient } from '@supabase/supabase-js';
import type { VaultSection } from '@/types/database';

export interface VaultSectionInput {
  name: string;
  description: string | null;
  position: number;
}

export interface VaultPublicationSectionPatch {
  section_id?: string | null;
  section_position?: number;
  featured?: boolean;
  featured_note?: string | null;
}

export async function fetchVaultSections(
  supabase: SupabaseClient,
  vaultId: string,
): Promise<VaultSection[]> {
  const { data, error } = await supabase
    .from('vault_sections')
    .select('*')
    .eq('vault_id', vaultId)
    .order('position', { ascending: true });
  if (error) throw error;
  return (data ?? []) as VaultSection[];
}

export async function createVaultSection(
  supabase: SupabaseClient,
  vaultId: string,
  input: VaultSectionInput,
): Promise<VaultSection> {
  const { data, error } = await supabase
    .from('vault_sections')
    .insert({ vault_id: vaultId, name: input.name, description: input.description, position: input.position })
    .select()
    .single();
  if (error) throw error;
  return data as VaultSection;
}

export async function updateVaultSection(
  supabase: SupabaseClient,
  sectionId: string,
  patch: Partial<VaultSectionInput>,
): Promise<VaultSection> {
  const { data, error } = await supabase
    .from('vault_sections')
    .update(patch)
    .eq('id', sectionId)
    .select()
    .single();
  if (error) throw error;
  return data as VaultSection;
}

export async function deleteVaultSection(
  supabase: SupabaseClient,
  sectionId: string,
): Promise<void> {
  const { error } = await supabase.from('vault_sections').delete().eq('id', sectionId);
  if (error) throw error;
}

/**
 * Persists a new section order in one transaction (arrange_sections): every section of the vault,
 * in the new order. Papers are left where they are.
 */
export async function reorderVaultSections(
  supabase: SupabaseClient,
  vaultId: string,
  sections: { id: string; name: string }[],
): Promise<void> {
  const { error } = await supabase.rpc('arrange_sections', {
    p_vault_id: vaultId,
    p_sections: sections.map((section) => ({ section_id: section.id, name: section.name })),
  });
  if (error) throw error;
}

/** Patches a vault_publications row's section/featured fields. Owner-only — enforced server-side by the vault_publications_section_owner_only trigger. */
export async function updateVaultPublicationSection(
  supabase: SupabaseClient,
  vaultPublicationId: string,
  patch: VaultPublicationSectionPatch,
): Promise<void> {
  const { error } = await supabase.from('vault_publications').update(patch).eq('id', vaultPublicationId);
  if (error) throw error;
}
