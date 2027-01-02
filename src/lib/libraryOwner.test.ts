import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchLibraryOwnerCounts, readLibraryOwner, ownerRules, storeLibraryOwner } from './libraryOwner';

beforeEach(() => localStorage.clear());

describe('the_library scope', () => {
  it('all is no rule; mine and shared are the owner rule the database reads', () => {
    expect(ownerRules('all')).toEqual([]);
    expect(ownerRules('mine')).toEqual([{ id: 'library-owner', field: 'owner', operator: 'equals', value: 'mine' }]);
    expect(ownerRules('shared')).toEqual([{ id: 'library-owner', field: 'owner', operator: 'equals', value: 'shared' }]);
  });

  it('the choice is remembered; anything unknown is all', () => {
    expect(readLibraryOwner()).toBe('all');
    storeLibraryOwner('shared');
    expect(readLibraryOwner()).toBe('shared');
    localStorage.setItem('refhub_library_owner', 'nonsense');
    expect(readLibraryOwner()).toBe('all');
  });

  it('counts mine and shared in one call (mine is what the researchers tab counts)', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { counts: [629, 4], any: 633 }, error: null });
    expect(await fetchLibraryOwnerCounts({ rpc } as never)).toEqual({ mine: 629, shared: 4, all: 633 });
    expect(rpc).toHaveBeenCalledWith('library_filter_counts', { p_filter_sets: [ownerRules('mine'), ownerRules('shared')] });
  });

  it('an error is thrown, never shown as zero', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'timeout' } });
    await expect(fetchLibraryOwnerCounts({ rpc } as never)).rejects.toMatchObject({ message: 'timeout' });
  });
});
