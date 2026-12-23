import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => {
  const calls: { kind: string; args: unknown[] }[] = [];
  const state = { scopePapers: [] as unknown[], otherRows: [] as unknown[] };
  const query = {
    select: (...a: unknown[]) => (calls.push({ kind: 'select', args: a }), query),
    in: (...a: unknown[]) => (calls.push({ kind: 'in', args: a }), query),
    ilike: (...a: unknown[]) => (calls.push({ kind: 'ilike', args: a }), query),
    order: () => query,
    limit: async (...a: unknown[]) => (calls.push({ kind: 'limit', args: a }), { data: state.otherRows, error: null }),
  };
  return {
    calls, state,
    from: vi.fn((table: string) => (calls.push({ kind: 'from', args: [table] }), query)),
    rpc: vi.fn(async (fn: string, args: unknown) => (calls.push({ kind: 'rpc', args: [fn, args] }), { data: { papers: state.scopePapers }, error: null })),
  };
});
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: db.from, rpc: db.rpc } }));

import { usePaperMentions } from './usePaperMentions';

const vaults = [{ id: 'v1', name: 'transformers' }, { id: 'v2', name: 'graphs' }];

beforeEach(() => { db.calls.length = 0; db.state.scopePapers = []; db.state.otherRows = []; db.from.mockClear(); db.rpc.mockClear(); });

describe('usePaperMentions', () => {
  it("searches the chat's vault first (title, authors, venue), then the other vaults by title, up to 8", async () => {
    db.state.scopePapers = [{ id: 'a', title: 'FlashAttention', year: 2022, vault_id: 'v1' }];
    db.state.otherRows = Array.from({ length: 9 }, (_, i) => ({ id: `g${i}`, title: `Flash graphs ${i}`, year: 2020, vault_id: 'v2' }));
    const { result } = renderHook(() => usePaperMentions('flash', { scopeVaultId: 'v1', vaults }));
    await waitFor(() => expect(result.current.results.length).toBe(8));
    expect(result.current.results[0]).toEqual({ id: 'a', title: 'FlashAttention', year: 2022, vaultId: 'v1', vaultName: 'transformers' });
    expect(result.current.results[1]).toMatchObject({ id: 'g0', vaultName: 'graphs' });
    expect(db.rpc).toHaveBeenCalledWith('list_vault_papers', expect.objectContaining({ p_vault_id: 'v1', p_query: 'flash', p_limit: 8 }));
    expect(db.calls).toContainEqual({ kind: 'from', args: ['readable_vault_publications'] });
    expect(db.calls).toContainEqual({ kind: 'in', args: ['vault_id', ['v2']] });
    expect(db.calls).toContainEqual({ kind: 'ilike', args: ['title', '%flash%'] });
  });

  it('without a chat vault, searches every vault bibbi may use by title', async () => {
    db.state.otherRows = [{ id: 'x', title: 'Graph drawing', year: null, vault_id: 'v2' }];
    const { result } = renderHook(() => usePaperMentions('graph', { scopeVaultId: null, vaults }));
    await waitFor(() => expect(result.current.results).toHaveLength(1));
    expect(db.rpc).not.toHaveBeenCalled();
    expect(db.calls).toContainEqual({ kind: 'in', args: ['vault_id', ['v1', 'v2']] });
  });

  it('asks nothing when there is no query open, and escapes % and _ in a query', async () => {
    const { result, rerender } = renderHook(({ q }) => usePaperMentions(q, { scopeVaultId: null, vaults }), { initialProps: { q: null as string | null } });
    expect(result.current.results).toEqual([]);
    expect(db.from).not.toHaveBeenCalled();
    rerender({ q: '50%_off' });
    await waitFor(() => expect(db.calls).toContainEqual({ kind: 'ilike', args: ['title', '%50\\%\\_off%'] }));
  });
});
