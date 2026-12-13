import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchLibraryPage, fetchWholeLibrary } from './libraryPaging';

// Two pages of entries: p-1 (a library paper with a copy c-1 in vault v-1) and s-2 (a stand-in,
// itself a copy in v-2, with a second copy c-3 in v-3). Relations reference copies, as they do
// when made in a vault.
const pages = [
  {
    papers: [{ id: 'p-1', is_library_record: true, title: 'One', authors: ['A'], created_at: '', updated_at: '' }],
    tags: { 'p-1': ['t-1'] }, vaults: { 'p-1': ['v-1'] }, copies: { 'p-1': ['c-1'] }, relation_counts: {}, total: 2,
    next_cursor: { k: 'x', id: 'p-1' },
  },
  {
    papers: [{ id: 's-2', is_library_record: false, created_by: 'other', title: 'Two', authors: null, original_publication_id: 'hidden', created_at: '', updated_at: '' }],
    tags: { 's-2': ['t-1', 't-2'] }, vaults: { 's-2': ['v-2', 'v-3'] }, copies: { 's-2': ['s-2', 'c-3'] }, relation_counts: {}, total: 2,
    next_cursor: null,
  },
];
const relations = [
  { id: 'r-1', publication_id: 'c-1', related_publication_id: 'c-3', relation_type: 'cites' },
  { id: 'r-2', publication_id: 'p-1', related_publication_id: 'c-1', relation_type: 'cites' },
  { id: 'r-3', publication_id: 's-2', related_publication_id: 'elsewhere', relation_type: 'cites' },
  { id: 'r-1', publication_id: 'c-1', related_publication_id: 'c-3', relation_type: 'cites' },
];

function fakeSupabase() {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const supabase = {
    rpc: (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (fn === 'list_library_papers') return Promise.resolve({ data: args.p_after ? pages[1] : pages[0], error: null });
      if (fn === 'relations_for_papers') {
        const chain = { order: () => chain, range: () => Promise.resolve({ data: relations, error: null }) };
        return chain;
      }
      throw new Error(`unexpected ${fn}`);
    },
    from: (table: string) => {
      calls.push({ fn: `from:${table}`, args: {} });
      const chain: Record<string, unknown> = {};
      chain.select = () => chain; chain.in = () => chain; chain.order = () => chain; chain.eq = () => chain; chain.or = () => chain;
      chain.range = () => Promise.resolve({
        data: table === 'vault_publications'
          ? [{ id: 'c-1', vault_id: 'v-1', original_publication_id: 'p-1' }, { id: 's-2', vault_id: 'v-2', original_publication_id: 'hidden' }, { id: 'c-3', vault_id: 'v-3', original_publication_id: 'hidden' }]
          : [],
        error: null,
      });
      return chain;
    },
  };
  return { supabase: supabase as unknown as SupabaseClient, calls };
}

describe('fetchWholeLibrary (#295)', () => {
  it('reads every page, 500 at a time, without asking for Drive PDFs', async () => {
    const { supabase, calls } = fakeSupabase();
    const whole = await fetchWholeLibrary(supabase);
    expect(whole.publications.map((p) => p.id)).toEqual(['p-1', 's-2']);
    expect(calls.filter((c) => c.fn === 'list_library_papers').map((c) => c.args.p_limit)).toEqual([500, 500]);
    expect(calls.some((c) => c.fn === 'from:publication_pdf_assets')).toBe(false);
  });

  it('puts relations between entries: copies become their entry, and self or outside links are dropped, once each', async () => {
    const { supabase, calls } = fakeSupabase();
    const whole = await fetchWholeLibrary(supabase);
    expect(whole.relations).toEqual([{ id: 'r-1', publication_id: 'p-1', related_publication_id: 's-2', relation_type: 'cites' }]);
    expect(new Set(calls.find((c) => c.fn === 'relations_for_papers')?.args.p_publication_ids as string[])).toEqual(new Set(['p-1', 'c-1', 's-2', 'c-3']));
  });

  it('has a tag link per entry and tag, and the copies with their vaults', async () => {
    const { supabase } = fakeSupabase();
    const whole = await fetchWholeLibrary(supabase);
    expect(whole.publicationTags.map((t) => `${t.publication_id}:${t.tag_id}`).sort()).toEqual(['p-1:t-1', 's-2:t-1', 's-2:t-2']);
    expect(whole.links.map((l) => `${l.id}@${l.vault_id}`).sort()).toEqual(['c-1@v-1', 'c-3@v-3', 's-2@v-2']);
  });
});

describe('fetchLibraryPage', () => {
  it('keeps which row each entry is: a library paper, or a vault copy and the paper behind it', async () => {
    const { supabase } = fakeSupabase();
    const first = await fetchLibraryPage(supabase, { search: '', filters: [], sortBy: 'created', sortDirection: 'desc' });
    const second = await fetchLibraryPage(supabase, { search: '', filters: [], sortBy: 'created', sortDirection: 'desc' }, first.nextCursor);
    expect(first.rowsMap).toEqual({ 'p-1': { vaultCopy: false, originalId: null } });
    expect(second.rowsMap).toEqual({ 's-2': { vaultCopy: true, originalId: 'hidden' } });
    expect(second.papers[0]).not.toHaveProperty('is_library_record');
  });
});
