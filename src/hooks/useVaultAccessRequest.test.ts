import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { User } from '@supabase/supabase-js';
import type { Vault } from '@/types/database';

// The user's request for the vault (vault_access_requests.maybeSingle), and requestVaultAccess.
let existing: { id: string; status: string; requested_role: string } | null = null;
const requested = vi.fn();
const toasts: { title: string; description?: string }[] = [];

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain; chain.eq = () => chain; chain.in = () => chain;
      chain.maybeSingle = () => Promise.resolve({ data: existing, error: null });
      return chain;
    },
  },
}));
vi.mock('@/hooks/useVaultAccess', () => ({
  requestVaultAccess: (...args: unknown[]) => { requested(...args); return Promise.resolve({ data: {}, error: null }); },
}));
vi.mock('@/lib/toast', () => ({ showToast: (t: { title: string; description?: string }) => { toasts.push(t); } }));

import { useVaultAccessRequest } from './useVaultAccessRequest';

const user = { id: 'u-1' } as User;
const vault = { id: 'v-1', name: 'V' } as Vault;

describe('useVaultAccessRequest (#266)', () => {
  beforeEach(() => { existing = null; requested.mockClear(); toasts.length = 0; });

  it('reports a pending request and its role', async () => {
    existing = { id: 'r-1', status: 'pending', requested_role: 'editor' };
    const { result } = renderHook(() => useVaultAccessRequest(user, 'v-1', vault, vi.fn()));
    await waitFor(() => expect(result.current.hasPendingRequest).toBe(true));
    expect(result.current.pendingRequestRole).toBe('editor');
  });

  it('checks access again once when the request was approved', async () => {
    existing = { id: 'r-1', status: 'approved', requested_role: 'viewer' };
    const refresh = vi.fn();
    const { rerender } = renderHook(({ v }) => useVaultAccessRequest(user, 'v-1', v, refresh), { initialProps: { v: vault } });
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    rerender({ v: { ...vault } as Vault });
    await new Promise((r) => setTimeout(r, 20));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('asks for viewer access and marks it pending', async () => {
    const refresh = vi.fn();
    const { result } = renderHook(() => useVaultAccessRequest(user, 'v-1', vault, refresh));
    await act(() => result.current.requestAccess('viewer'));
    expect(requested).toHaveBeenCalledWith('v-1', 'u-1', '', 'viewer');
    expect(toasts.at(-1)?.title).toBe('Request submitted');
    expect(result.current.hasPendingRequest).toBe(true);
    expect(refresh).toHaveBeenCalled();
  });

  it('asks for editor access with a note', async () => {
    const { result } = renderHook(() => useVaultAccessRequest(user, 'v-1', vault, vi.fn()));
    await act(() => result.current.requestAccess('editor'));
    expect(requested).toHaveBeenCalledWith('v-1', 'u-1', 'Requesting edit access to this public vault.', 'editor');
    expect(toasts.at(-1)?.title).toBe('Edit access requested');
    expect(result.current.pendingRequestRole).toBe('editor');
  });

  it("doesn't ask again while a request is pending", async () => {
    const { result } = renderHook(() => useVaultAccessRequest(user, 'v-1', vault, vi.fn()));
    existing = { id: 'r-1', status: 'pending', requested_role: 'viewer' };
    await act(() => result.current.requestAccess('viewer'));
    expect(requested).not.toHaveBeenCalled();
    expect(toasts.at(-1)).toMatchObject({ title: 'Request already pending', description: 'Your access request is pending approval.' });
  });

  it('does nothing signed out', async () => {
    const { result } = renderHook(() => useVaultAccessRequest(null, 'v-1', vault, vi.fn()));
    await act(() => result.current.requestAccess('viewer'));
    expect(requested).not.toHaveBeenCalled();
    expect(result.current.hasPendingRequest).toBe(false);
  });
});
