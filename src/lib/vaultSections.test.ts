import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  fetchVaultSections,
  createVaultSection,
  updateVaultSection,
  deleteVaultSection,
  reorderVaultSections,
  updateVaultPublicationSection,
} from './vaultSections';

describe('fetchVaultSections', () => {
  it('selects sections for a vault ordered by position', async () => {
    const sections = [{ id: 's1', vault_id: 'v1', name: 'starter_papers', description: null, position: 0, created_at: '', updated_at: '' }];
    const supabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => Promise.resolve({ data: sections, error: null }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    const result = await fetchVaultSections(supabase, 'v1');
    expect(result).toEqual(sections);
  });

  it('throws when the query errors', async () => {
    const supabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => Promise.resolve({ data: null, error: new Error('boom') }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    await expect(fetchVaultSections(supabase, 'v1')).rejects.toThrow('boom');
  });
});

describe('createVaultSection', () => {
  it('inserts a section at the given position and returns it', async () => {
    const created = { id: 's2', vault_id: 'v1', name: 'evaluation', description: 'how we test it', position: 1, created_at: '', updated_at: '' };
    const supabase = {
      from: () => ({
        insert: (row: Record<string, unknown>) => ({
          select: () => ({
            single: () => {
              expect(row).toMatchObject({ vault_id: 'v1', name: 'evaluation', description: 'how we test it', position: 1 });
              return Promise.resolve({ data: created, error: null });
            },
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    const result = await createVaultSection(supabase, 'v1', { name: 'evaluation', description: 'how we test it', position: 1 });
    expect(result).toEqual(created);
  });
});

describe('updateVaultSection', () => {
  it('updates the given fields and returns the updated row', async () => {
    const updated = { id: 's1', vault_id: 'v1', name: 'renamed', description: null, position: 0, created_at: '', updated_at: '' };
    const supabase = {
      from: () => ({
        update: (patch: Record<string, unknown>) => ({
          eq: () => ({
            select: () => ({
              single: () => {
                expect(patch).toEqual({ name: 'renamed' });
                return Promise.resolve({ data: updated, error: null });
              },
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    const result = await updateVaultSection(supabase, 's1', { name: 'renamed' });
    expect(result).toEqual(updated);
  });
});

describe('deleteVaultSection', () => {
  it('deletes the section by id', async () => {
    let deletedId: string | undefined;
    const supabase = {
      from: () => ({
        delete: () => ({
          eq: (_col: string, id: string) => {
            deletedId = id;
            return Promise.resolve({ error: null });
          },
        }),
      }),
    } as unknown as SupabaseClient;

    await deleteVaultSection(supabase, 's1');
    expect(deletedId).toBe('s1');
  });
});

describe('reorderVaultSections', () => {
  it('saves the order with one arrange_sections call that leaves papers where they are', async () => {
    const calls: { fn: string; params: unknown }[] = [];
    const supabase = {
      rpc: (fn: string, params: unknown) => { calls.push({ fn, params }); return Promise.resolve({ data: {}, error: null }); },
    } as unknown as SupabaseClient;
    await reorderVaultSections(supabase, 'v1', [{ id: 's2', name: 'b' }, { id: 's1', name: 'a' }]);
    expect(calls).toEqual([{ fn: 'arrange_sections', params: { p_vault_id: 'v1', p_sections: [{ section_id: 's2', name: 'b' }, { section_id: 's1', name: 'a' }] } }]);
  });

  it('throws when the save fails', async () => {
    const supabase = { rpc: () => Promise.resolve({ data: null, error: { message: 'insufficient_access' } }) } as unknown as SupabaseClient;
    await expect(reorderVaultSections(supabase, 'v1', [{ id: 's1', name: 'a' }])).rejects.toMatchObject({ message: 'insufficient_access' });
  });
});

describe('updateVaultPublicationSection', () => {
  it('patches only the given fields on the vault_publications row', async () => {
    let capturedPatch: Record<string, unknown> | undefined;
    const supabase = {
      from: () => ({
        update: (patch: Record<string, unknown>) => ({
          eq: () => {
            capturedPatch = patch;
            return Promise.resolve({ error: null });
          },
        }),
      }),
    } as unknown as SupabaseClient;

    await updateVaultPublicationSection(supabase, 'vp1', { featured: true, featured_note: 'why it matters' });
    expect(capturedPatch).toEqual({ featured: true, featured_note: 'why it matters' });
  });
});
