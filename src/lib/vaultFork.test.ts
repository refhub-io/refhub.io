import { beforeEach, describe, expect, it, vi } from 'vitest';

// Each table answers one query; `from` records which tables were read. `.single()` answers come
// from a per-table queue, list reads (awaited, or a .range() page) from `lists`, capped at 1000
// rows like PostgREST, and inserts are recorded.
const results: Record<string, unknown> = {};
const singles: Record<string, unknown[]> = {};
const lists: Record<string, unknown[]> = {};
const inserts: { table: string; rows: unknown }[] = [];
const tablesRead: string[] = [];
const events: string[] = [];
const rpcs: { fn: string; args: unknown }[] = [];
vi.mock('@/integrations/supabase/client', () => {
  const chain = (table: string) => {
    const query = {
      select: () => query,
      eq: () => query,
      insert: (rows: unknown) => (inserts.push({ table, rows }), events.push(`insert:${table}`), query),
      maybeSingle: async () => ({ data: results[table] ?? null, error: null }),
      single: async () => ({ data: singles[table]?.shift() ?? null, error: null }),
      then: (resolve: (value: { data: unknown[]; error: null }) => unknown) => Promise.resolve({ data: (lists[table] ?? []).slice(0, 1000), error: null }).then(resolve),
      order: () => query,
      // A page, capped at 1000 rows as PostgREST does.
      range: (from: number, to: number) => Promise.resolve({ data: (lists[table] ?? []).slice(from, Math.min(to + 1, from + 1000)), error: null }),
    };
    return query;
  };
  return { supabase: {
    from: (table: string) => (tablesRead.push(table), chain(table)),
    rpc: async (fn: string, args: unknown) => (rpcs.push({ fn, args }), events.push(`rpc:${fn}`), { data: null, error: null }),
  } };
});

import type { User } from '@supabase/supabase-js';
import { forkVault, getVaultForkInfo } from './vaultFork';

describe('getVaultForkInfo', () => {
  beforeEach(() => {
    for (const store of [results, singles, lists]) for (const key of Object.keys(store)) delete store[key];
    tablesRead.length = 0;
    inserts.length = 0;
  });

  it('says nothing for a vault that is not a fork', async () => {
    expect(await getVaultForkInfo('v1')).toEqual({ forkedFrom: null });
  });

  it('names the original and its owner', async () => {
    results.vault_forks = { original_vault_id: 'orig' };
    results.vaults = { id: 'orig', name: 'graphs', public_slug: 'graphs-1', user_id: 'u1' };
    results.profiles = { display_name: 'Priya', username: 'priya_raman' };
    expect(await getVaultForkInfo('v1')).toEqual({
      forkedFrom: { id: 'orig', name: 'graphs', public_slug: 'graphs-1', owner: { display_name: 'Priya', username: 'priya_raman' } },
    });
  });

  it('says the original was deleted, without looking it up', async () => {
    results.vault_forks = { original_vault_id: null };
    expect(await getVaultForkInfo('v1')).toEqual({ forkedFrom: null, originalDeleted: true });
    expect(tablesRead).toEqual(['vault_forks']);
  });
});

describe('forkVault', () => {
  beforeEach(() => {
    for (const store of [results, singles, lists]) for (const key of Object.keys(store)) delete store[key];
    tablesRead.length = 0;
    inserts.length = 0;
  });

  // A fork copies the papers, never their notes, reading state or star (#463): those are the original
  // vault's members' own. It reads them through readable_vault_publications, which is what someone
  // outside the vault may read.
  it('copies the papers through the readable view, without notes, reading state or star', async () => {
    singles.vaults = [{ id: 'orig', name: 'graphs', description: null, color: '#000', category: null, abstract: null }, { id: 'fork' }];
    lists.readable_vault_publications = [
      { id: 'p1', original_publication_id: 'c1', title: 'A paper', authors: ['Ann'], notes: 'the owner\'s notes', reading_state: 'read', important: true },
    ];
    await forkVault('orig', { id: 'me' } as User);
    expect(tablesRead).toContain('readable_vault_publications');
    expect(tablesRead.filter((t) => t === 'vault_publications')).toHaveLength(1);
    const copies = inserts.find((i) => i.table === 'vault_publications')?.rows as Record<string, unknown>[];
    expect(copies).toHaveLength(1);
    expect(copies[0]).toMatchObject({ vault_id: 'fork', title: 'A paper', created_by: 'me' });
    expect(copies[0].notes ?? null).toBeNull();
    expect(copies[0]).not.toHaveProperty('reading_state');
    expect(copies[0]).not.toHaveProperty('important');
  });
});

describe('forkVault and syncing later (#297)', () => {
  beforeEach(() => {
    for (const store of [results, singles, lists]) for (const key of Object.keys(store)) delete store[key];
    tablesRead.length = 0;
    inserts.length = 0;
    events.length = 0;
    rpcs.length = 0;
  });

  it('sets up the sync baselines for the new fork after copying its papers', async () => {
    singles.vaults = [{ id: 'orig', name: 'graphs', description: null, color: '#000', category: null, abstract: null }, { id: 'fork' }];
    lists.readable_vault_publications = [{ id: 'p1', original_publication_id: 'c1', title: 'A paper', authors: [] }];
    await forkVault('orig', { id: 'me' } as User);
    expect(rpcs).toEqual([{ fn: 'init_fork_baselines', args: { p_fork_vault_id: 'fork' } }]);
    expect(events.indexOf('rpc:init_fork_baselines')).toBeGreaterThan(events.lastIndexOf('insert:vault_publications'));
  });
});

describe('forkVault, a large vault', () => {
  beforeEach(() => {
    for (const store of [results, singles, lists]) for (const key of Object.keys(store)) delete store[key];
    tablesRead.length = 0;
    inserts.length = 0;
  });

  // PostgREST answers an unpaged select with its first 1000 rows and no error.
  it('copies every paper past 1000, not just the first page', async () => {
    singles.vaults = [{ id: 'orig', name: 'big', description: null, color: '#000', category: null, abstract: null }, { id: 'fork' }];
    lists.readable_vault_publications = Array.from({ length: 2500 }, (_, i) => ({ id: `p${i}`, original_publication_id: null, title: `Paper ${i}`, authors: [] }));
    await forkVault('orig', { id: 'me' } as User);
    const copies = inserts.filter((i) => i.table === 'vault_publications').flatMap((i) => i.rows as { title: string }[]);
    expect(copies).toHaveLength(2500);
    expect(new Set(copies.map((c) => c.title)).size).toBe(2500);
  });
});
