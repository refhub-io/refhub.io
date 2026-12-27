import { describe, it, expect } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { replacePaperTags } from './paperRows';

describe('replacePaperTags', () => {
  // One database call, set_paper_tags, which gives the paper exactly these tags in one transaction.
  const rpcClient = (error: unknown = null) => {
    const calls: { fn: string; params: unknown }[] = [];
    const supabase = {
      rpc: (fn: string, params: unknown) => { calls.push({ fn, params }); return Promise.resolve({ data: [], error }); },
      from: () => { throw new Error('no table writes: the function does it'); },
    } as unknown as SupabaseClient;
    return { supabase, calls };
  };

  it('saves a vault copy’s tags with set_paper_tags', async () => {
    const { supabase, calls } = rpcClient();
    await replacePaperTags(supabase, { id: 'copy', vaultCopy: true }, ['b', 'c']);
    expect(calls).toEqual([{ fn: 'set_paper_tags', params: { p_vault_publication_id: 'copy', p_tag_ids: ['b', 'c'] } }]);
  });

  it('saves a library paper’s tags with set_paper_tags', async () => {
    const { supabase, calls } = rpcClient();
    await replacePaperTags(supabase, { id: 'p', vaultCopy: false }, []);
    expect(calls).toEqual([{ fn: 'set_paper_tags', params: { p_publication_id: 'p', p_tag_ids: [] } }]);
  });

  it('throws when the save fails', async () => {
    const { supabase } = rpcClient({ message: 'denied' });
    await expect(replacePaperTags(supabase, { id: 'p', vaultCopy: false }, ['a'])).rejects.toMatchObject({ message: 'denied' });
  });
});
