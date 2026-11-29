import { beforeEach, describe, expect, it, vi } from 'vitest';

// Each table answers one query; `from` records which tables were read.
const results: Record<string, unknown> = {};
const tablesRead: string[] = [];
vi.mock('@/integrations/supabase/client', () => {
  const chain = (table: string) => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: results[table] ?? null, error: null }),
    };
    return query;
  };
  return { supabase: { from: (table: string) => (tablesRead.push(table), chain(table)) } };
});

import { getVaultForkInfo } from './vaultFork';

describe('getVaultForkInfo', () => {
  beforeEach(() => {
    for (const key of Object.keys(results)) delete results[key];
    tablesRead.length = 0;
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
