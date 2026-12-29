import type { ReactNode } from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { useInbox } from './useInbox';

// Fresh QueryClient per render so each test's cache is isolated -- useInbox
// is now react-query-backed (shared cache across every mounted call, e.g.
// Sidebar's pending-count pill and the Inbox page itself), so reusing one
// QueryClient across tests would leak mutations from an earlier test into a
// later one via the shared ['inbox-items', 'user-1'] cache entry.
function renderUseInbox() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useInbox(), { wrapper });
}

const mockItems = [
  { id: 'item-2', user_id: 'user-1', status: 'pending', source_type: 'doi', source_ref: '10.1/b',
    parsed_fields: { title: 'B' }, suggested_vault_id: null, suggested_tag_ids: null,
    duplicate_of_publication_id: null, filed_publication_id: null, duplicate_of_vault_publication_id: null, filed_vault_publication_id: null, sort_order: 0,
    created_at: '2026-01-02T00:00:00.000Z', updated_at: '2026-01-02T00:00:00.000Z' },
  { id: 'item-1', user_id: 'user-1', status: 'pending', source_type: 'manual', source_ref: 'A',
    parsed_fields: { title: 'A' }, suggested_vault_id: null, suggested_tag_ids: null,
    duplicate_of_publication_id: null, filed_publication_id: null, duplicate_of_vault_publication_id: null, filed_vault_publication_id: null, sort_order: 0,
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z' },
];

const mockUpdate = vi.fn().mockResolvedValue({ data: null, error: null });
const mockInsert = vi.fn();
let mockUpdateError: unknown = null;
// accept_inbox_item() returns the new copy's and paper's ids, as a one-row table.
const mockRpc = vi.fn();
let mockRpcError: unknown = null;

// Captures the handler passed to each .on('postgres_changes', {event}, handler)
// call so tests can simulate an incoming realtime event by invoking it directly.
const realtimeHandlers: Record<string, (payload: unknown) => void> = {};
const mockRemoveChannel = vi.fn();
const mockChannel = vi.fn();

const mockFetchDOIMetadata = vi.fn();
vi.mock('@/lib/bibtex', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/bibtex')>()), fetchDOIMetadata: (...args: unknown[]) => mockFetchDOIMetadata(...args) }));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'user-1', email: 'user@example.com' }, session: null }),
}));

vi.mock('@/integrations/supabase/client', () => {
  return {
    supabase: {
      from: (table: string) => {
        if (table !== 'inbox_items') throw new Error(`unexpected table ${table}`);
        return {
          select: vi.fn(function(this: unknown) { return this; }),
          eq: vi.fn(function(this: unknown) { return this; }),
          order: vi.fn(function(this: unknown) { return this; }),
          then: vi.fn(function(onFulfill: (value: { data: unknown; error: null }) => unknown) { return onFulfill({ data: mockItems, error: null }); }),
          insert: (...args: unknown[]) => {
            mockInsert(...args);
            return { select: vi.fn().mockReturnThis(), single: vi.fn().mockResolvedValue({
              data: { ...mockItems[0], id: 'new-item', ...(args[0] as Record<string, unknown>[])[0] }, error: null,
            }) };
          },
          update: (...args: unknown[]) => {
            mockUpdate(...args);
            return {
              eq: vi.fn().mockResolvedValue({ data: null, error: mockUpdateError })
            };
          },
        };
      },
      channel: (...args: unknown[]) => {
        mockChannel(...args);
        // Mirrors the real @supabase/realtime-js guard: calling .on() after
        // .subscribe() has already fired on this channel throws. Faithful
        // enough to this to have actually caught the production bug (two
        // simultaneous useInbox() mounts each creating a channel with the
        // identical topic name), rather than a mock that just happens not
        // to reproduce the failure mode.
        let subscribed = false;
        const chan = {
          on: (_type: string, config: { event: string }, handler: (payload: unknown) => void) => {
            if (subscribed) {
              throw new Error('cannot add `postgres_changes` callbacks after `subscribe()`.');
            }
            realtimeHandlers[config.event] = handler;
            return chan;
          },
          subscribe: () => {
            subscribed = true;
            return chan;
          },
        };
        return chan;
      },
      removeChannel: (...args: unknown[]) => mockRemoveChannel(...args),
      rpc: (...args: unknown[]) => {
        mockRpc(...args);
        return Promise.resolve(mockRpcError
          ? { data: null, error: mockRpcError }
          : { data: [{ vault_publication_id: 'new-copy-id', publication_id: 'new-pub-id' }], error: null });
      },
    },
  };
});

describe('useInbox', () => {
  beforeEach(() => {
    mockUpdate.mockClear();
    mockInsert.mockClear();
    mockRpc.mockClear();
    mockRpcError = null;
    mockUpdateError = null;
    Object.assign(mockItems[1], { duplicate_of_publication_id: null, duplicate_of_vault_publication_id: null });
    mockRemoveChannel.mockClear();
    mockChannel.mockClear();
    delete realtimeHandlers.INSERT;
    delete realtimeHandlers.UPDATE;
    delete realtimeHandlers.DELETE;
  });

  it('loads pending items ordered by sort_order then created_at', async () => {
    const { result } = renderUseInbox();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.map((i) => i.id)).toEqual(['item-2', 'item-1']);
  });

  it('acceptItem files the item in one call and drops it from the queue', async () => {
    const { result } = renderUseInbox();
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { await result.current.acceptItem('item-1', 'vault-1', ['tag-1']); });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith('accept_inbox_item', {
      p_inbox_item_id: 'item-1', p_target_vault_id: 'vault-1', p_tag_ids: ['tag-1'],
    });
    // Separate writes are what left papers behind when one failed (#225).
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
    // react-query tells the hook about the cache change a tick later.
    await waitFor(() => expect(result.current.items.map((i) => i.id)).toEqual(['item-2']));
  });

  it('acceptItem throws the error and keeps the item when filing fails', async () => {
    const { result } = renderUseInbox();
    await waitFor(() => expect(result.current.loading).toBe(false));
    mockRpcError = { code: '42501', message: "you can't add papers to this vault" };
    await act(async () => {
      await expect(result.current.acceptItem('item-1', 'vault-1', [])).rejects.toMatchObject({ code: '42501' });
    });
    // Give a wrong removal the tick it would take to show.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(result.current.items.map((i) => i.id)).toEqual(['item-2', 'item-1']);
  });

  it('postponeItem bumps sort_order without changing status', async () => {
    const { result } = renderUseInbox();
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { await result.current.postponeItem('item-1'); });
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ sort_order: expect.any(Number) }),
    );
    expect(mockUpdate).not.toHaveBeenCalledWith(expect.objectContaining({ status: 'rejected' }));
  });

  it('rejectItem does not remove item if update fails', async () => {
    const { result } = renderUseInbox();
    await waitFor(() => expect(result.current.loading).toBe(false));
    const initialLength = result.current.items.length;

    // Set up the mock to return an error
    mockUpdateError = new Error('RLS policy violation');

    await act(async () => { await result.current.rejectItem('item-1'); });

    // Item should still be in the list
    expect(result.current.items.length).toBe(initialLength);
    expect(result.current.items.find((i) => i.id === 'item-1')).toBeDefined();
  });

  it('mergeItem is a no-op when the item has no known duplicate target', async () => {
    // Regression test: mergeItem used to unconditionally mark the item
    // 'merged' with filed_publication_id defaulting to null when
    // duplicate_of_publication_id wasn't set -- silently discarding the
    // item with no record of what it was supposed to match. mockItems'
    // 'item-1' has duplicate_of_publication_id: null.
    const { result } = renderUseInbox();
    await waitFor(() => expect(result.current.loading).toBe(false));
    const initialLength = result.current.items.length;

    await act(async () => { await result.current.mergeItem('item-1'); });

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(result.current.items.length).toBe(initialLength);
    expect(result.current.items.find((i) => i.id === 'item-1')).toBeDefined();
  });

  it('mergeItem files the item as the vault copy it duplicates when that copy has no library record', async () => {
    Object.assign(mockItems[1], { duplicate_of_vault_publication_id: 'copy-9' });
    const { result } = renderUseInbox();
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.mergeItem('item-1'); });

    expect(mockUpdate).toHaveBeenCalledWith({ status: 'merged', filed_publication_id: null, filed_vault_publication_id: 'copy-9' });
  });

  it('mergeItem files the item as the library paper it duplicates', async () => {
    Object.assign(mockItems[1], { duplicate_of_publication_id: 'pub-1' });
    const { result } = renderUseInbox();
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.mergeItem('item-1'); });

    expect(mockUpdate).toHaveBeenCalledWith({ status: 'merged', filed_publication_id: 'pub-1', filed_vault_publication_id: null });
  });

  it('updateItemHints rejects with the error when the hints cannot be saved', async () => {
    const { result } = renderUseInbox();
    await waitFor(() => expect(result.current.loading).toBe(false));
    mockUpdateError = new Error('violates foreign key constraint');

    await expect(result.current.updateItemHints('item-1', { suggested_vault_id: 'v1' })).rejects.toThrow('violates foreign key constraint');
    expect(result.current.items.find((i) => i.id === 'item-1')?.suggested_vault_id).toBeNull();
  });

  it('adds a pending item that arrives via realtime INSERT from outside this tab', async () => {
    const { result } = renderUseInbox();
    await waitFor(() => expect(result.current.loading).toBe(false));

    const agentItem = {
      id: 'agent-item', user_id: 'user-1', status: 'pending', source_type: 'doi', source_ref: '10.1/c',
      parsed_fields: { title: 'C' }, suggested_vault_id: null, suggested_tag_ids: null,
      duplicate_of_publication_id: null, filed_publication_id: null, duplicate_of_vault_publication_id: null, filed_vault_publication_id: null, sort_order: 0,
      created_at: '2026-01-03T00:00:00.000Z', updated_at: '2026-01-03T00:00:00.000Z',
    };
    act(() => { realtimeHandlers.INSERT({ new: agentItem }); });

    await waitFor(() => expect(result.current.items.find((i) => i.id === 'agent-item')).toBeDefined());
  });

  it('ignores a realtime INSERT for a non-pending item', async () => {
    const { result } = renderUseInbox();
    await waitFor(() => expect(result.current.loading).toBe(false));
    const initialLength = result.current.items.length;

    await act(async () => { realtimeHandlers.INSERT({ new: { ...mockItems[0], id: 'other-item', status: 'rejected' } }); });

    expect(result.current.items.length).toBe(initialLength);
  });

  it('removes an item when a realtime UPDATE moves it out of pending', async () => {
    const { result } = renderUseInbox();
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => { realtimeHandlers.UPDATE({ new: { ...mockItems[0], status: 'accepted' } }); });

    await waitFor(() => expect(result.current.items.find((i) => i.id === 'item-2')).toBeUndefined());
  });

  it('removes an item when a realtime DELETE arrives', async () => {
    const { result } = renderUseInbox();
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => { realtimeHandlers.DELETE({ old: { id: 'item-1' } }); });

    await waitFor(() => expect(result.current.items.find((i) => i.id === 'item-1')).toBeUndefined());
  });

  it('unsubscribes the realtime channel on unmount', async () => {
    const { result, unmount } = renderUseInbox();
    await waitFor(() => expect(result.current.loading).toBe(false));

    unmount();

    expect(mockRemoveChannel).toHaveBeenCalledTimes(1);
  });

  it('regression: two simultaneous mounts for the same user share one channel instead of crashing', async () => {
    // Sidebar.tsx (always mounted) and the Inbox page both call useInbox()
    // at once for the same signed-in user. Production crash: each mount
    // independently called supabase.channel('inbox-items-<userId>').on(...),
    // and the second one landed on a channel the first had already
    // subscribed, throwing "cannot add postgres_changes callbacks ...
    // after subscribe()". Both mounts here share one QueryClient, exactly
    // like the app's single QueryClientProvider.
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    let first: ReturnType<typeof renderHook<ReturnType<typeof useInbox>, unknown>>;
    let second: ReturnType<typeof renderHook<ReturnType<typeof useInbox>, unknown>>;
    expect(() => {
      first = renderHook(() => useInbox(), { wrapper });
      second = renderHook(() => useInbox(), { wrapper });
    }).not.toThrow();

    await waitFor(() => expect(first.result.current.loading).toBe(false));
    await waitFor(() => expect(second.result.current.loading).toBe(false));

    // One shared channel for both mounts, not one each.
    expect(mockChannel).toHaveBeenCalledTimes(1);

    // Ref-counted: the channel survives the first unmount (second mount
    // still needs it) and is only removed once the last one unmounts.
    first!.unmount();
    expect(mockRemoveChannel).not.toHaveBeenCalled();

    second!.unmount();
    expect(mockRemoveChannel).toHaveBeenCalledTimes(1);
  });

  // Check a paper before filing it (#551): an item's abstract, looked up by its DOI and kept.
  describe('fetchAbstract', () => {
    beforeEach(() => { mockFetchDOIMetadata.mockReset(); mockUpdate.mockClear(); });

    it('looks the DOI up, saves the abstract into the item, and answers it', async () => {
      mockFetchDOIMetadata.mockResolvedValue({ title: 'B', abstract: 'Found.' });
      const { result } = renderUseInbox();
      await waitFor(() => expect(result.current.loading).toBe(false));
      let found: string | null = null;
      await act(async () => { found = await result.current.fetchAbstract('item-2'); });
      expect(found).toBe('Found.');
      expect(mockFetchDOIMetadata).toHaveBeenCalledWith('10.1/b');
      expect(mockUpdate).toHaveBeenCalledWith({ parsed_fields: { title: 'B', abstract: 'Found.' } });
      // react-query tells the hook about the cache change a tick later.
      await waitFor(() => expect(result.current.items.find((i) => i.id === 'item-2')?.parsed_fields.abstract).toBe('Found.'));
    });

    it('answers null and saves nothing when no provider has an abstract', async () => {
      mockFetchDOIMetadata.mockResolvedValue({ title: 'B' });
      const { result } = renderUseInbox();
      await waitFor(() => expect(result.current.loading).toBe(false));
      let found: string | null = 'x';
      await act(async () => { found = await result.current.fetchAbstract('item-2'); });
      expect(found).toBeNull();
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('answers null without a lookup for an item with no DOI', async () => {
      const { result } = renderUseInbox();
      await waitFor(() => expect(result.current.loading).toBe(false));
      let found: string | null = 'x';
      await act(async () => { found = await result.current.fetchAbstract('item-1'); });
      expect(found).toBeNull();
      expect(mockFetchDOIMetadata).not.toHaveBeenCalled();
    });
  });
});
