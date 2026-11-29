import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { RESEARCHERS_PAGE_SIZE, fetchResearchersPage } from './researchers';

describe('fetchResearchersPage', () => {
  it('asks for the newest researchers first by default', async () => {
    const page = { researchers: [], total: 0 };
    const rpc = vi.fn().mockResolvedValue({ data: page, error: null });

    await expect(fetchResearchersPage({ rpc } as unknown as SupabaseClient)).resolves.toBe(page);
    expect(rpc).toHaveBeenCalledWith('get_researchers', { p_search: null, p_sort: 'joined', p_limit: RESEARCHERS_PAGE_SIZE, p_offset: 0 });
  });

  it('passes the search, sort and offset through', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { researchers: [], total: 0 }, error: null });
    await fetchResearchersPage({ rpc } as unknown as SupabaseClient, { search: 'graph', sort: 'publications', offset: 72 });
    expect(rpc).toHaveBeenCalledWith('get_researchers', { p_search: 'graph', p_sort: 'publications', p_limit: RESEARCHERS_PAGE_SIZE, p_offset: 72 });
  });

  it('throws the error when the call fails', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'boom' } });
    await expect(fetchResearchersPage({ rpc } as unknown as SupabaseClient)).rejects.toEqual({ message: 'boom' });
  });
});
