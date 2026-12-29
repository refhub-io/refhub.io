import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addVaultPaperWithCitations } from './paperWrites';

describe('addVaultPaperWithCitations', () => {
  it('adds the paper and its citation links in one database call', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { publication: { id: 'new' }, publication_tags: [], relations_added: 2 }, error: null });
    const result = await addVaultPaperWithCitations({ rpc } as unknown as SupabaseClient, 'v1', { title: 'Found' }, { cites: ['x'], citedBy: ['y'] });
    expect(rpc).toHaveBeenCalledWith('add_vault_paper_with_citations', { p_vault_id: 'v1', p_data: { title: 'Found' }, p_cites: ['x'], p_cited_by: ['y'] });
    expect(result.publication.id).toBe('new');
    expect(result.relationsAdded).toBe(2);
  });

  it('surfaces the database error', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: new Error('every linked paper must be in this vault') });
    await expect(addVaultPaperWithCitations({ rpc } as unknown as SupabaseClient, 'v1', { title: 'x' }, { cites: ['z'], citedBy: [] })).rejects.toThrow(/same vault|this vault/);
  });
});
