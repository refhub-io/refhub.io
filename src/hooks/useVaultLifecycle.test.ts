import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { Vault } from '@/types/database';

// Each query resolves to the result queued for its table (and the rpc to rpcResult).
const calls: { table: string; verb: string; args: unknown[] }[] = [];
const results: Record<string, { data: unknown; error: unknown }> = {};
let rpcResult: { data: unknown; error: unknown } = { data: null, error: null };

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const result = () => results[table] ?? { data: null, error: null };
      const builder: Record<string, unknown> = {};
      for (const verb of ['select', 'insert', 'update', 'eq']) {
        builder[verb] = (...args: unknown[]) => { calls.push({ table, verb, args }); return builder; };
      }
      builder.single = () => Promise.resolve(result());
      builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject);
      return builder;
    },
    rpc: (name: string, args: unknown) => { calls.push({ table: 'rpc', verb: name, args: [args] }); return Promise.resolve(rpcResult); },
  },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
const invalidateVaults = vi.fn();
vi.mock('@/hooks/useVaults', () => ({ useInvalidateVaults: () => invalidateVaults }));
vi.mock('@/lib/toast', () => ({ showToast: vi.fn() }));

import { useVaultLifecycle } from './useVaultLifecycle';
import { showToast } from '@/lib/toast';

const vault = (over: Partial<Vault> = {}) => ({ id: 'v1', name: 'ml papers', user_id: 'me', archived_at: null, ...over }) as Vault;
const lastToast = () => vi.mocked(showToast).mock.calls.at(-1)?.[0];
const hook = () => renderHook(() => useVaultLifecycle()).result.current;

beforeEach(() => {
  calls.length = 0;
  for (const k of Object.keys(results)) delete results[k];
  rpcResult = { data: null, error: null };
  vi.mocked(showToast).mockClear();
  invalidateVaults.mockClear();
});

describe('createVault / updateVault', () => {
  it('creates a vault for the signed-in user', async () => {
    results.vaults = { data: vault({ id: 'new' }), error: null };
    await expect(hook().createVault({ name: 'ml papers' })).resolves.toMatchObject({ id: 'new' });
    expect(calls.find((c) => c.verb === 'insert')?.args[0]).toEqual([{ name: 'ml papers', user_id: 'me' }]);
    expect(lastToast()).toMatchObject({ title: 'Vault created ✨', description: 'Created “ml papers”.' });
    expect(invalidateVaults).toHaveBeenCalled();
  });

  it('updates a vault and says which', async () => {
    results.vaults = { data: vault({ name: 'renamed' }), error: null };
    await expect(hook().updateVault('v1', { name: 'renamed' })).resolves.toMatchObject({ name: 'renamed' });
    expect(calls.filter((c) => c.verb === 'eq').map((c) => c.args)).toEqual([['id', 'v1']]);
    expect(lastToast()).toMatchObject({ title: 'Vault updated ✨', description: 'Saved changes to “renamed”.' });
  });

  it('shows a failed save and rethrows it, so VaultDialog stays open', async () => {
    const failure = { message: 'name too long' };
    results.vaults = { data: null, error: failure };
    await expect(hook().updateVault('v1', { name: 'x' })).rejects.toBe(failure);
    expect(lastToast()).toMatchObject({ title: 'Could not save vault', description: 'name too long', severity: 'error' });
    expect(invalidateVaults).not.toHaveBeenCalled();
  });
  it("says only the owner can save a vault the update didn't match, as for a shared vault", async () => {
    const failure = { code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object' };
    results.vaults = { data: null, error: failure };
    await expect(hook().updateVault('shared', { name: 'x' })).rejects.toBe(failure);
    expect(lastToast()).toMatchObject({ title: 'Could not save vault', description: "Only the vault's owner can change its settings." });
  });
});

describe('archiveVault', () => {
  it('archives an owned vault and returns it', async () => {
    results.vaults = { data: vault({ archived_at: '2026-12-03' }), error: null };
    await expect(hook().archiveVault(vault())).resolves.toMatchObject({ archived_at: '2026-12-03' });
    expect(lastToast()?.title).toBe('Vault archived');
  });

  it("does nothing to someone else's vault", async () => {
    await expect(hook().archiveVault(vault({ user_id: 'other' }))).resolves.toBeNull();
    expect(calls).toEqual([]);
  });

  it('reports a failure with its message', async () => {
    results.vaults = { data: null, error: { message: 'permission denied' } };
    await expect(hook().archiveVault(vault())).resolves.toBeNull();
    expect(lastToast()).toMatchObject({ title: 'Could not archive vault', description: 'permission denied' });
  });
});

describe('deleteVault', () => {
  it('deletes a vault without forks', async () => {
    results.vault_forks = { data: [], error: null };
    await expect(hook().deleteVault(vault())).resolves.toBe('deleted');
    expect(calls.find((c) => c.table === 'rpc')).toMatchObject({ verb: 'delete_vault', args: [{ p_vault_id: 'v1' }] });
    expect(lastToast()).toMatchObject({ title: 'Vault deleted', description: '“ml papers” was deleted.' });
  });

  it('keeps a vault with forks', async () => {
    results.vault_forks = { data: [{ id: 'f1' }, { id: 'f2' }], error: null };
    await expect(hook().deleteVault(vault())).resolves.toBe('has-forks');
    expect(calls.some((c) => c.table === 'rpc')).toBe(false);
    expect(lastToast()?.description).toMatch(/has 2 forks/);
  });

  it('does not delete when the fork check itself fails', async () => {
    results.vault_forks = { data: null, error: { message: 'timeout' } };
    await expect(hook().deleteVault(vault())).resolves.toBe('failed');
    expect(calls.some((c) => c.table === 'rpc')).toBe(false);
    expect(lastToast()).toMatchObject({ title: 'Could not delete vault', description: 'timeout' });
  });

  it('reports a failed delete', async () => {
    results.vault_forks = { data: [], error: null };
    rpcResult = { data: null, error: { message: 'has shares' } };
    await expect(hook().deleteVault(vault())).resolves.toBe('failed');
    expect(invalidateVaults).not.toHaveBeenCalled();
  });

  it("does nothing to someone else's vault", async () => {
    await expect(hook().deleteVault(vault({ user_id: 'other' }))).resolves.toBe('failed');
    expect(calls).toEqual([]);
  });
});
