import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

// The notifications table and its realtime channel, as the hook sees them.
let rows: Record<string, unknown>[] = [];
let fetches = 0;
const handlers: Record<string, (payload: Record<string, unknown>) => void> = {};
let channelsOpened = 0;
const removeChannel = vi.fn();
const updates: unknown[] = [];

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@/integrations/supabase/client', () => {
  const query = () => {
    const chain: Record<string, unknown> = {};
    chain.select = () => chain; chain.eq = () => chain; chain.order = () => chain;
    chain.limit = () => { fetches += 1; return Promise.resolve({ data: rows, error: null }); };
    chain.update = (patch: unknown) => { updates.push(patch); return { eq: () => ({ eq: () => Promise.resolve({ error: null }), then: (ok: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(ok) }) }; };
    chain.delete = () => ({ eq: () => Promise.resolve({ error: null }) });
    return chain;
  };
  return {
    supabase: {
      from: () => query(),
      channel: () => {
        channelsOpened += 1;
        const ch: Record<string, unknown> = {};
        ch.on = (_type: string, opts: { event: string }, cb: (payload: Record<string, unknown>) => void) => { handlers[opts.event] = cb; return ch; };
        ch.subscribe = () => ch;
        return ch;
      },
      removeChannel: (...args: unknown[]) => removeChannel(...args),
    },
  };
});

import { useNotifications } from './useNotifications';

const note = (id: string, read = false) => ({ id, user_id: 'user-1', type: 'vault_shared', title: id, message: null, data: null, read, created_at: '' });

describe('useNotifications (#236)', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rows = [note('n1'), note('n2', true)];
    fetches = 0; channelsOpened = 0; updates.length = 0;
    removeChannel.mockReset();
  });

  it('shares one fetch and one realtime channel between every component that shows notifications', async () => {
    const first = renderHook(() => useNotifications(), { wrapper });
    const second = renderHook(() => useNotifications(), { wrapper });
    await waitFor(() => expect(first.result.current.notifications).toHaveLength(2));
    expect(second.result.current.notifications).toHaveLength(2);
    expect(fetches).toBe(1);
    expect(channelsOpened).toBe(1);
    expect(first.result.current.unreadCount).toBe(1);

    first.unmount();
    expect(removeChannel).not.toHaveBeenCalled();
    second.unmount();
    expect(removeChannel).toHaveBeenCalledTimes(1);
  });

  it('applies realtime inserts, updates and deletes once, for everyone, with the unread count following', async () => {
    const a = renderHook(() => useNotifications(), { wrapper });
    const b = renderHook(() => useNotifications(), { wrapper });
    await waitFor(() => expect(a.result.current.notifications).toHaveLength(2));

    act(() => handlers.INSERT({ new: note('n3') }));
    act(() => handlers.INSERT({ new: note('n3') }));
    // React Query tells its observers a tick later: wait for it.
    await waitFor(() => expect(b.result.current.notifications.map((n) => n.id)).toEqual(['n3', 'n1', 'n2']));
    expect(b.result.current.unreadCount).toBe(2);

    act(() => handlers.UPDATE({ new: note('n1', true) }));
    await waitFor(() => expect(a.result.current.unreadCount).toBe(1));

    act(() => handlers.DELETE({ old: note('n3') }));
    await waitFor(() => expect(a.result.current.notifications.map((n) => n.id)).toEqual(['n1', 'n2']));
    expect(a.result.current.unreadCount).toBe(0);
  });

  it('marking read updates every copy', async () => {
    const a = renderHook(() => useNotifications(), { wrapper });
    const b = renderHook(() => useNotifications(), { wrapper });
    await waitFor(() => expect(a.result.current.unreadCount).toBe(1));
    await act(async () => { await a.result.current.markAsRead('n1'); });
    expect(updates).toEqual([{ read: true }]);
    await waitFor(() => expect(b.result.current.unreadCount).toBe(0));
  });
});
