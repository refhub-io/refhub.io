import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAllVaultPapers } from './vaultPaging';

// list_vault_papers over n papers; the cursor is the index of the next one.
function pagedClient(n: number) {
  const limits: number[] = [];
  const client = {
    rpc: async (_fn: string, args: { p_after: { id: string } | null; p_limit: number }) => {
      limits.push(args.p_limit);
      const start = args.p_after ? Number(args.p_after.id) : 0;
      const end = Math.min(start + args.p_limit, n);
      const papers = Array.from({ length: end - start }, (_, i) => ({ id: `vp-${start + i}`, title: `Paper ${start + i}`, authors: [] }));
      return { data: { papers, tag_links: [], relation_counts: {}, pdf_assets: [], total: n, next_cursor: end < n ? { k: null, id: String(end) } : null }, error: null };
    },
  } as unknown as SupabaseClient;
  return { client, limits };
}

describe('fetchAllVaultPapers', () => {
  it('reads every paper past 1000, a page of 500 at a time', async () => {
    const { client, limits } = pagedClient(1234);
    const papers = await fetchAllVaultPapers(client, 'vault-1');
    expect(papers).toHaveLength(1234);
    expect(new Set(papers.map((p) => p.id)).size).toBe(1234);
    expect(limits).toEqual([500, 500, 500]);
  });
});
