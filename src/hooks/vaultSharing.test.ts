import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import type { Vault, VaultShare } from '@/types/database';

// A fake client: each query records its table, operation and filters, and answers from `answers`.
const { calls, answers, showToast, realtime } = vi.hoisted(() => ({
  calls: [] as { table: string; op: string; payload?: unknown; filters: [string, unknown][] }[],
  answers: {} as Record<string, (call: { op: string; filters: [string, unknown][]; payload?: unknown }) => { data: unknown; error: unknown }>,
  showToast: vi.fn(),
  realtime: { handler: null as null | (() => void), removed: 0 },
}));
vi.mock('@/integrations/supabase/client', () => {
  const query = (table: string) => {
    const call = { table, op: 'select', payload: undefined as unknown, filters: [] as [string, unknown][] };
    calls.push(call);
    const answer = () => Promise.resolve((answers[`${table}:${call.op}`] ?? (() => ({ data: [], error: null })))(call));
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'order', 'limit', 'or']) b[m] = () => b;
    b.eq = (col: string, val: unknown) => { call.filters.push([col, val]); return b; };
    b.insert = (payload: unknown) => { call.op = 'insert'; call.payload = payload; return b; };
    b.update = (payload: unknown) => { call.op = 'update'; call.payload = payload; return b; };
    b.delete = () => { call.op = 'delete'; return b; };
    b.single = answer;
    b.maybeSingle = answer;
    b.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => answer().then(ok, bad);
    return b;
  };
  return {
    supabase: {
      from: query,
      rpc: (fn: string, args: unknown) => {
        calls.push({ table: `rpc:${fn}`, op: 'rpc', payload: args, filters: [] });
        return Promise.resolve((answers[`rpc:${fn}`] ?? (() => ({ data: [], error: null })))({ op: 'rpc', filters: [], payload: args }));
      },
      channel: () => {
        const ch = { on: (_t: string, _f: unknown, h: () => void) => { realtime.handler = h; return ch; }, subscribe: () => ch };
        return ch;
      },
      removeChannel: () => { realtime.removed += 1; },
    },
  };
});
vi.mock('@/lib/toast', () => ({ showToast }));

import { useVaultShares } from './useVaultShares';
import { useIncomingAccessRequests } from './useIncomingAccessRequests';
import { useShareUserSearch, sanitizeProfileSearch } from './useShareUserSearch';

const vault = { id: 'vault-1', name: 'V' } as Vault;
const toastSource = createRef<HTMLElement>();
const share = (id: string, extra: Partial<VaultShare> = {}) => ({ id, vault_id: 'vault-1', role: 'viewer', created_at: '2026-12-01', shared_with_user_id: `u-${id}`, shared_with_name: `Name ${id}`, shared_with_email: `${id}@x.org`, ...extra }) as VaultShare;
const of = (table: string, op: string) => calls.filter((c) => c.table === table && c.op === op);

beforeEach(() => {
  calls.length = 0;
  for (const k of Object.keys(answers)) delete answers[k];
  showToast.mockReset();
  realtime.handler = null;
  realtime.removed = 0;
});

describe('useVaultShares', () => {
  const setup = (extra: Partial<Parameters<typeof useVaultShares>[0]> = {}) =>
    renderHook(() => useVaultShares({ vault, open: true, userId: 'owner', userEmail: 'owner@x.org', toastSource, ...extra }));

  it("loads the vault's shares on open, filling in a missing name from the profile", async () => {
    answers['vault_shares:select'] = () => ({ data: [share('a'), share('b', { shared_with_name: null })], error: null });
    answers['profiles:select'] = () => ({ data: { display_name: 'Grace Hopper', username: 'grace' }, error: null });
    const { result } = setup();
    await waitFor(() => expect(result.current.shares).toHaveLength(2));
    expect(result.current.shares.map((s) => s.shared_with_name)).toEqual(['Name a', 'Grace Hopper']);
    expect(of('vault_shares', 'select')[0].filters).toEqual([['vault_id', 'vault-1']]);
  });

  it('loads nothing while closed, and nothing for a new vault', () => {
    renderHook(() => useVaultShares({ vault, open: false, userId: 'owner', userEmail: undefined, toastSource }));
    renderHook(() => useVaultShares({ vault: null, open: true, userId: 'owner', userEmail: undefined, toastSource }));
    expect(of('vault_shares', 'select')).toHaveLength(0);
  });

  it('shares with a picked user, then reloads and reports', async () => {
    const onChange = vi.fn();
    const { result } = setup({ onChange });
    let outcome: unknown;
    await act(async () => { outcome = await result.current.add('grace', 'editor', { user_id: 'u-grace', display_name: 'Grace', username: 'grace' }); });
    expect(outcome).toBe(true);
    expect(of('vault_shares', 'insert')[0].payload).toEqual({
      vault_id: 'vault-1', shared_with_email: null, shared_by: 'owner', role: 'editor', shared_with_user_id: 'u-grace', shared_with_name: 'Grace',
    });
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'User added ✨' }));
    expect(onChange).toHaveBeenCalled();
  });

  it('finds a typed email or exact username, and says when there is no such user', async () => {
    answers['rpc:find_profile_by_email'] = () => ({ data: [{ user_id: 'u-ada', display_name: null, username: 'ada' }], error: null });
    const { result } = setup();
    await act(async () => { await result.current.add('Ada@X.org', 'viewer', null); });
    expect(of('vault_shares', 'insert')[0].payload).toMatchObject({ shared_with_email: 'ada@x.org', shared_with_user_id: 'u-ada', shared_with_name: 'ada' });

    answers['profiles:select'] = () => ({ data: null, error: null });
    let outcome: unknown;
    await act(async () => { outcome = await result.current.add('nobody', 'viewer', null); });
    expect(outcome).toBe('no_user');
    expect(of('profiles', 'select').at(-1)?.filters).toEqual([['username', 'nobody']]);
    expect(of('vault_shares', 'insert')).toHaveLength(1);
  });

  it("won't share with the owner", async () => {
    const { result } = setup();
    await act(async () => { await result.current.add('owner@x.org', 'viewer', null); });
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cannot share with yourself', severity: 'error' }));
    expect(of('vault_shares', 'insert')).toHaveLength(0);
  });

  it('changes a role and removes a share; a failure is reported', async () => {
    const { result } = setup();
    await act(async () => { await result.current.updateRole('s-1', 'editor'); });
    await act(async () => { await result.current.remove('s-2'); });
    expect(of('vault_shares', 'update')[0]).toMatchObject({ payload: { role: 'editor' }, filters: [['id', 's-1']] });
    expect(of('vault_shares', 'delete')[0].filters).toEqual([['id', 's-2']]);
    answers['vault_shares:delete'] = () => ({ data: null, error: { message: 'denied' } });
    await act(async () => { await result.current.remove('s-3'); });
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Could not remove user', description: 'denied', severity: 'error' }));
  });
});

describe('useIncomingAccessRequests', () => {
  const request = (id: string, extra: Record<string, unknown> = {}) => ({ id, vault_id: 'vault-1', requester_id: `u-${id}`, requester_email: `${id}@x.org`, requester_name: null, requested_role: 'viewer', status: 'pending', note: null, created_at: '2026-12-01', ...extra });

  it('loads pending requests on open, each set to the role it asked for', async () => {
    answers['vault_access_requests:select'] = () => ({ data: [request('a', { requested_role: 'editor', requester_name: 'Ada' }), request('b')], error: null });
    const { result } = renderHook(() => useIncomingAccessRequests({ vault, open: true, userId: 'owner', toastSource }));
    await waitFor(() => expect(result.current.requests).toHaveLength(2));
    expect(result.current.requests.map((r) => r.display_name)).toEqual(['Ada', 'b@x.org']);
    expect(result.current.roles).toEqual({ a: 'editor', b: 'viewer' });
    expect(of('vault_access_requests', 'select')[0].filters).toEqual([['vault_id', 'vault-1'], ['status', 'pending']]);
  });

  it('reloads when a request arrives, and closes the channel when the dialog closes', async () => {
    const { rerender } = renderHook(({ open }) => useIncomingAccessRequests({ vault, open, userId: 'owner', toastSource }), { initialProps: { open: true } });
    await waitFor(() => expect(of('vault_access_requests', 'select')).toHaveLength(1));
    act(() => realtime.handler?.());
    await waitFor(() => expect(of('vault_access_requests', 'select')).toHaveLength(2));
    expect(showToast).toHaveBeenCalledWith({ title: 'New access request received' });
    rerender({ open: false });
    expect(realtime.removed).toBe(1);
  });

  it('approving shares the vault in the chosen role and closes the request', async () => {
    answers['profiles:select'] = () => ({ data: { display_name: 'Ada L', username: 'ada' }, error: null });
    const onApproved = vi.fn();
    const { result } = renderHook(() => useIncomingAccessRequests({ vault, open: true, userId: 'owner', toastSource, onApproved }));
    await act(async () => { await result.current.approve(request('a') as never, 'editor'); });
    expect(of('vault_shares', 'insert')[0].payload).toEqual({
      vault_id: 'vault-1', shared_by: 'owner', role: 'editor', shared_with_user_id: 'u-a', shared_with_name: 'Ada L', shared_with_email: 'a@x.org',
    });
    expect(of('vault_access_requests', 'update')[0]).toMatchObject({ payload: { status: 'approved' }, filters: [['id', 'a']] });
    expect(onApproved).toHaveBeenCalled();
  });

  it('rejecting closes the request; a failure is reported', async () => {
    const { result } = renderHook(() => useIncomingAccessRequests({ vault, open: true, userId: 'owner', toastSource }));
    await act(async () => { await result.current.reject(request('b') as never); });
    expect(of('vault_access_requests', 'update')[0]).toMatchObject({ payload: { status: 'rejected' }, filters: [['id', 'b']] });
    answers['vault_access_requests:update'] = () => ({ data: null, error: { message: 'nope' } });
    await act(async () => { await result.current.reject(request('c') as never); });
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Could not update access request', severity: 'error' }));
  });
});

describe('useShareUserSearch', () => {
  it('suggests matching users after a pause, without the owner or people already shared with', async () => {
    vi.useFakeTimers();
    answers['profiles:select'] = () => ({ data: [{ user_id: 'owner' }, { user_id: 'u-a' }, { user_id: 'u-new', display_name: 'New', username: 'new' }], error: null });
    const { result } = renderHook(() => useShareUserSearch({ query: 'ne', enabled: true, shares: [share('a')], userId: 'owner' }));
    expect(result.current.loading).toBe(true);
    expect(of('profiles', 'select')).toHaveLength(0);
    await act(async () => { await vi.advanceTimersByTimeAsync(260); });
    vi.useRealTimers();
    expect(result.current.suggestions.map((s) => s.user_id)).toEqual(['u-new']);
    expect(result.current.loading).toBe(false);
  });

  it("doesn't search under two characters or while disabled", () => {
    renderHook(() => useShareUserSearch({ query: 'a', enabled: true, shares: [], userId: 'owner' }));
    renderHook(() => useShareUserSearch({ query: 'ada', enabled: false, shares: [], userId: 'owner' }));
    expect(calls).toHaveLength(0);
  });

  it('strips what would break the profiles filter', () => {
    expect(sanitizeProfileSearch('  a%b_c,(d)   e ')).toBe('abcd e');
  });
});
