import { describe, expect, it } from 'vitest';
import { WHOLE_VAULT_KEY, queryPersistOptions } from '@/lib/queryClient';

// What goes into the IndexedDB copy of the cache.
describe('queryPersistOptions', () => {
  const shouldPersist = queryPersistOptions().dehydrateOptions.shouldDehydrateQuery;
  const query = (queryKey: readonly unknown[], status = 'success', data: unknown = { ok: true }) => ({ queryKey, state: { status, data } });

  it('keeps successful queries with data', () => {
    expect(shouldPersist(query(['vault-content', 'user-1', 'vault-1']))).toBe(true);
  });

  it('leaves out failed or empty queries', () => {
    expect(shouldPersist(query(['vault-content', 'user-1', 'vault-1'], 'error'))).toBe(false);
    expect(shouldPersist({ queryKey: ['vault-content', 'user-1', 'vault-1'], state: { status: 'success', data: undefined } })).toBe(false);
  });

  it('leaves out the whole-vault copies, which load only when needed (#265)', () => {
    expect(shouldPersist(query([WHOLE_VAULT_KEY, 'user-1', 'vault-1']))).toBe(false);
  });
});
