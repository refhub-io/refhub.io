import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import type { RelationshipSuggestion } from '@/lib/relationshipSuggestions';

const { db, runVaultRelationshipScan, fetchRelationsForPublicationIds, showToast, showError } = vi.hoisted(() => ({
  db: { papers: [] as Record<string, unknown>[], inserted: [] as unknown[], insertError: null as null | { code?: string; message: string }, paperQueries: [] as string[] },
  runVaultRelationshipScan: vi.fn(),
  fetchRelationsForPublicationIds: vi.fn(),
  showToast: vi.fn(),
  showError: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const b: Record<string, unknown> = {};
      let vaultId = '';
      b.select = () => b;
      b.order = () => b;
      b.eq = (_c: string, v: string) => { vaultId = v; return b; };
      b.range = () => { db.paperQueries.push(vaultId); return Promise.resolve({ data: db.papers, error: null }); };
      b.insert = (row: unknown) => { db.inserted.push(row); return Promise.resolve({ error: db.insertError }); };
      return table === 'vault_publications' || table === 'publication_relations' ? b : null;
    },
  },
}));
vi.mock('@/lib/vaultRelationshipScan', () => ({ runVaultRelationshipScan }));
vi.mock('@/lib/fetchRelations', () => ({ fetchRelationsForPublicationIds }));
vi.mock('@/lib/toast', () => ({ showToast, showError }));

import { useVaultRelationshipScan } from './useVaultRelationshipScan';

const toastSource = createRef<HTMLElement>();
const paper = (id: string) => ({ id, vault_id: 'vault-1', title: `paper ${id}`, created_by: 'owner', authors: ['A'], original_publication_id: `orig-${id}` });
const suggestion = (source: string, target: string): RelationshipSuggestion => ({ sourcePublicationId: source, sourceTitle: source, targetPublicationId: target, targetTitle: target, discoveredVia: 'references' });
const result = (suggestions: RelationshipSuggestion[], skippedCount = 0) => ({ suggestions, skippedCount });
type Options = Parameters<typeof useVaultRelationshipScan>[0];
const options = (extra: Partial<Options> = {}): Options => ({ vaultId: 'vault-1', open: true, userId: 'owner', readOnly: false, toastSource, ...extra });
const setup = (extra: Partial<Options> = {}) => renderHook((props: Options) => useVaultRelationshipScan(props), { initialProps: options(extra) });

beforeEach(() => {
  db.papers = [paper('p1'), paper('p2')];
  db.inserted = [];
  db.insertError = null;
  db.paperQueries = [];
  runVaultRelationshipScan.mockReset();
  fetchRelationsForPublicationIds.mockReset().mockResolvedValue({ data: [{ id: 'r-1', publication_id: 'p1', related_publication_id: 'x', relation_type: 'cites' }, { id: 'r-2', publication_id: 'y', related_publication_id: 'z', relation_type: 'cites' }], error: null });
  showToast.mockReset();
  showError.mockReset();
});

describe('useVaultRelationshipScan', () => {
  it("loads the vault's own papers and relations on open", async () => {
    const { result: hook } = setup();
    await waitFor(() => expect(hook.current.publications.map((p) => p.id)).toEqual(['p1', 'p2']));
    expect(db.paperQueries).toEqual(['vault-1']);
    expect(fetchRelationsForPublicationIds).toHaveBeenCalledWith(expect.anything(), ['p1', 'p2', 'orig-p1', 'orig-p2']);
  });

  it('loads nothing while closed, and starts over for another vault', async () => {
    const { result: hook, rerender } = setup({ open: false });
    expect(db.paperQueries).toEqual([]);
    rerender(options());
    await waitFor(() => expect(hook.current.publications).toHaveLength(2));
    runVaultRelationshipScan.mockResolvedValue(result([suggestion('p1', 'p2')]));
    await act(() => hook.current.scan());
    expect(hook.current.suggestions).toHaveLength(1);
    rerender(options({ vaultId: 'vault-2' }));
    expect(hook.current.suggestions).toEqual([]);
    await waitFor(() => expect(db.paperQueries).toEqual(['vault-1', 'vault-2']));
  });

  it("scans the vault's papers against its relations (only those touching its papers), adding only new suggestions", async () => {
    const { result: hook } = setup();
    await waitFor(() => expect(hook.current.publications).toHaveLength(2));
    runVaultRelationshipScan.mockResolvedValue(result([suggestion('p1', 'p2')]));
    await act(() => hook.current.scan());
    await act(() => hook.current.scan());
    expect(hook.current.suggestions).toEqual([suggestion('p1', 'p2')]);
    const [papers, relations, , opts] = runVaultRelationshipScan.mock.calls[0];
    expect(papers.map((p: { id: string }) => p.id)).toEqual(['p1', 'p2']);
    expect(relations.map((r: { id: string }) => r.id)).toEqual(['r-1']);
    expect(opts).toBeUndefined();
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'No new relationships found' }));
  });

  it('says why a scan found nothing, offers a forced rescan after skips, and counts failures', async () => {
    const { result: hook } = setup();
    await waitFor(() => expect(hook.current.publications).toHaveLength(2));
    runVaultRelationshipScan.mockImplementation(async (_p, _r, onProgress) => { onProgress({ failed: 1, rateLimited: 2 }); return result([], 3); });
    await act(() => hook.current.scan());
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'No new suggestions' }));
    expect(hook.current.canForceRescan).toBe(true);
    expect(hook.current.lastScanFailedCount).toBe(3);

    runVaultRelationshipScan.mockImplementation(async () => result([]));
    await act(() => hook.current.scan(true));
    expect(runVaultRelationshipScan.mock.calls.at(-1)?.[3]).toEqual({ skipRecentMs: 0 });
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'No relationships found' }));
    expect(hook.current.canForceRescan).toBe(false);
  });

  it('reports a failed scan', async () => {
    const { result: hook } = setup();
    runVaultRelationshipScan.mockRejectedValue(new Error('rate limited'));
    await act(() => hook.current.scan());
    expect(showError).toHaveBeenCalledWith('Could not scan for relationships', 'rate limited', { source: toastSource });
    expect(hook.current.scanning).toBe(false);
  });

  it("approving adds the relation, and a later scan knows it (a forced rescan doesn't suggest it again)", async () => {
    const { result: hook } = setup();
    await waitFor(() => expect(hook.current.publications).toHaveLength(2));
    runVaultRelationshipScan.mockResolvedValue(result([suggestion('p1', 'p2')]));
    await act(() => hook.current.scan());
    await act(() => hook.current.approve(suggestion('p1', 'p2')));
    expect(db.inserted).toEqual([{ publication_id: 'p1', related_publication_id: 'p2', relation_type: 'cites', created_by: 'owner' }]);
    expect(hook.current.suggestions).toEqual([]);
    await act(() => hook.current.scan(true));
    const relations = runVaultRelationshipScan.mock.calls.at(-1)?.[1] as { publication_id: string; related_publication_id: string }[];
    expect(relations.some((r) => r.publication_id === 'p1' && r.related_publication_id === 'p2')).toBe(true);
  });

  it('keeps a suggestion whose relation could not be saved, saying why', async () => {
    const { result: hook } = setup();
    runVaultRelationshipScan.mockResolvedValue(result([suggestion('p1', 'p2')]));
    await act(() => hook.current.scan());
    db.insertError = { code: '23505', message: 'duplicate' };
    await act(() => hook.current.approve(suggestion('p1', 'p2')));
    expect(showError).toHaveBeenCalledWith('Already linked', 'These papers are already linked.');
    db.insertError = { code: '42501', message: 'denied' };
    await act(() => hook.current.approve(suggestion('p1', 'p2')));
    expect(showError).toHaveBeenLastCalledWith('Permission denied', "You don't have permission to link papers in this vault.");
    expect(hook.current.suggestions).toHaveLength(1);
    expect(hook.current.approvingKey).toBeNull();
  });

  it('does nothing for an archived vault; dismisses one and clears all', async () => {
    const archived = setup({ readOnly: true });
    await act(() => archived.result.current.scan());
    await act(() => archived.result.current.approve(suggestion('p1', 'p2')));
    expect(runVaultRelationshipScan).not.toHaveBeenCalled();
    expect(db.inserted).toEqual([]);

    const { result: hook } = setup();
    runVaultRelationshipScan.mockResolvedValue(result([suggestion('p1', 'p2'), suggestion('p2', 'p1')]));
    await act(() => hook.current.scan());
    act(() => hook.current.dismiss(suggestion('p1', 'p2')));
    expect(hook.current.suggestions).toEqual([suggestion('p2', 'p1')]);
    act(() => hook.current.clear());
    expect(hook.current.suggestions).toEqual([]);
  });
});
