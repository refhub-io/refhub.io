// find_duplicates in a vault: two copies there merge into one (merge_vault_copies), and, if you tick
// "also merge in all_papers", the two library papers behind them too, in the same call.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Publication } from '@/types/database';

const db = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: db }));
const { buildVaultMergePlan, libraryMergeForCopies, executeVaultMergePlan } = await import('./dupeMerge');

const pub = (over: Partial<Publication> & { id: string }) => ({ title: 'Attention', authors: ['Ann'], year: 2017, doi: null, created_at: '2026-01-01', user_id: 'me', original_publication_id: null, ...over }) as unknown as Publication;
const left = pub({ id: 'k', original_publication_id: 'Ok', doi: '10.1/a', journal: 'NeurIPS' } as never);
const right = pub({ id: 'd', original_publication_id: 'Od', doi: '10.1/b', year: 2018 });

beforeEach(() => { db.rpc.mockReset(); db.from.mockReset(); });

describe('buildVaultMergePlan', () => {
  it('keeps the chosen copy and takes the chosen details, the kept side by default', () => {
    const plan = buildVaultMergePlan('v1', left, right, { survivor: 'left', fieldChoices: { year: 'right' } });
    expect(plan).toMatchObject({ vaultId: 'v1', keepCopyId: 'k', dropCopyId: 'd' });
    expect(plan.copyPatch).toMatchObject({ doi: '10.1/a', year: 2018, journal: 'NeurIPS' });
  });

  it('keeping the other copy flips which is dropped', () => {
    expect(buildVaultMergePlan('v1', left, right, { survivor: 'right', fieldChoices: {} })).toMatchObject({ keepCopyId: 'd', dropCopyId: 'k' });
  });
});

describe('libraryMergeForCopies ("also merge in all_papers")', () => {
  const originals = [pub({ id: 'Ok', doi: '10.1/a' }), pub({ id: 'Od', doi: '10.1/b', year: 2018 })];
  const links = [
    { id: 'k', vault_id: 'v1', original_publication_id: 'Ok' },
    { id: 'd', vault_id: 'v1', original_publication_id: 'Od' },
    { id: 'b', vault_id: 'v2', original_publication_id: 'Od' },
  ];

  it("merges the kept copy's library paper with the other one; other vaults' copies follow", () => {
    const plan = libraryMergeForCopies(left, right, 'left', { year: 'right' }, originals, links, 'me')!;
    expect(plan).toMatchObject({ survivorId: 'Ok', loserId: 'Od', repointCopyIds: ['b'], deleteCopyIds: [] });
    expect(plan.survivorPatch).toMatchObject({ doi: '10.1/a', year: 2018 });
  });

  it("doesn't apply without two different library papers of your own", () => {
    expect(libraryMergeForCopies(left, pub({ id: 'd', original_publication_id: null }), 'left', {}, originals, links, 'me')).toBeNull();
    expect(libraryMergeForCopies(left, pub({ id: 'd', original_publication_id: 'Ok' }), 'left', {}, originals, links, 'me')).toBeNull();
    expect(libraryMergeForCopies(left, right, 'left', {}, [originals[0], pub({ id: 'Od', user_id: 'someone else' })], links, 'me')).toBeNull();
    expect(libraryMergeForCopies(left, right, 'left', {}, [originals[0]], links, 'me')).toBeNull();
  });
});

describe('the stored pdf, when both copies have one', () => {
  const left = pub({ id: 'k' }); const right = pub({ id: 'd' });
  it('picking the dropped copy\'s pdf asks the database to keep that one (take_drop_pdf)', async () => {
    const plan = buildVaultMergePlan('v1', left, right, { survivor: 'left', fieldChoices: {}, pdfSide: 'right' });
    expect(plan.takeDropPdf).toBe(true);
    db.rpc.mockResolvedValue({ data: null, error: null });
    await executeVaultMergePlan(plan);
    expect(db.rpc.mock.calls[0][1].p_plan).toMatchObject({ keep_copy_id: 'k', drop_copy_id: 'd', take_drop_pdf: true });
  });
  it('the kept copy\'s own pdf (or no pick) sends no flag: the database keeps it, as before', async () => {
    expect(buildVaultMergePlan('v1', left, right, { survivor: 'right', fieldChoices: {}, pdfSide: 'right' }).takeDropPdf).toBeFalsy();
    const plan = buildVaultMergePlan('v1', left, right, { survivor: 'left', fieldChoices: {} });
    db.rpc.mockResolvedValue({ data: null, error: null });
    await executeVaultMergePlan(plan);
    expect(db.rpc.mock.calls.at(-1)![1].p_plan).not.toHaveProperty('take_drop_pdf');
  });
});

describe('executeVaultMergePlan', () => {
  it('does the whole merge, library included, in one database call', async () => {
    db.rpc.mockResolvedValue({ data: null, error: null });
    await executeVaultMergePlan(
      { vaultId: 'v1', keepCopyId: 'k', dropCopyId: 'd', copyPatch: { doi: '10.1/a' } },
      { survivorId: 'Ok', loserId: 'Od', survivorPatch: {}, repointCopyIds: ['b'], deleteCopyIds: [], droppedCopyReplacements: [] },
    );
    expect(db.rpc).toHaveBeenCalledTimes(1);
    expect(db.rpc).toHaveBeenCalledWith('merge_vault_copies', { p_plan: {
      vault_id: 'v1', keep_copy_id: 'k', drop_copy_id: 'd', copy_patch: { doi: '10.1/a' },
      library: { survivor_id: 'Ok', loser_id: 'Od', survivor_patch: {}, repoint_copy_ids: ['b'], delete_copy_ids: [], dropped_copy_replacements: [] },
    } });
  });

  it('without the library part, sends none', async () => {
    db.rpc.mockResolvedValue({ data: null, error: null });
    await executeVaultMergePlan({ vaultId: 'v1', keepCopyId: 'k', dropCopyId: 'd', copyPatch: {} });
    expect(db.rpc.mock.calls[0][1].p_plan).not.toHaveProperty('library');
  });

  it("throws the database's reason when it can't finish (nothing changed)", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { message: 'merging copies: the kept copy could not be changed (permission?)' } });
    await expect(executeVaultMergePlan({ vaultId: 'v1', keepCopyId: 'k', dropCopyId: 'd', copyPatch: {} })).rejects.toThrow('permission');
  });
});

describe('loadLibraryForCopies', () => {
  it('reads the library papers behind two copies and every vault copy of them, and fails loudly', async () => {
    const { loadLibraryForCopies } = await import('./dupeMerge');
    const calls: string[] = [];
    db.from.mockImplementation((table: string) => ({
      select: () => ({ in: (col: string, ids: string[]) => { calls.push(`${table}.${col}=${ids.join(',')}`); return Promise.resolve({ data: table === 'publications' ? [{ id: 'Ok' }] : [{ id: 'k', vault_id: 'v1', original_publication_id: 'Ok' }], error: null }); } }),
    }));
    const result = await loadLibraryForCopies(['Ok', 'Od']);
    expect(calls).toEqual(['publications.id=Ok,Od', 'vault_publications.original_publication_id=Ok,Od']);
    expect(result.originals).toHaveLength(1);
    expect(result.links).toHaveLength(1);
    db.from.mockImplementation(() => ({ select: () => ({ in: () => Promise.resolve({ data: null, error: { message: 'boom' } }) }) }));
    await expect(loadLibraryForCopies(['Ok'])).rejects.toThrow('boom');
  });

  it('nothing to read without ids', async () => {
    const { loadLibraryForCopies } = await import('./dupeMerge');
    expect(await loadLibraryForCopies([])).toEqual({ originals: [], links: [] });
    expect(db.from).not.toHaveBeenCalled();
  });
});

describe('tagCounter', () => {
  it('counts tags per paper, for library papers and vault copies alike', async () => {
    const { tagCounter } = await import('./dupeMerge');
    const count = tagCounter([
      { publication_id: 'p1', vault_publication_id: null }, { publication_id: 'p1', vault_publication_id: null },
      { publication_id: null, vault_publication_id: 'c1' },
    ]);
    expect([count('p1'), count('c1'), count('none')]).toEqual([2, 1, 0]);
    expect(tagCounter(undefined)('x')).toBe(0);
  });
});
