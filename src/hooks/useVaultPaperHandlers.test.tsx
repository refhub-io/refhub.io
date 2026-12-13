import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import type { Publication } from '@/types/database';

// The shared operations and the content actions the handlers write through.
const ops = {
  updateVaultPublication: vi.fn(),
  updateVaultPublications: vi.fn(),
  updatePublicationTags: vi.fn(),
  createVaultPublication: vi.fn(),
  updateTag: vi.fn(),
  deleteTag: vi.fn(),
};
const content = {
  updateLastActivity: vi.fn(),
  updatePdfAsset: vi.fn(),
  removePublications: vi.fn(),
  addTags: vi.fn(),
};
const toasts: { title: string; severity?: string }[] = [];

vi.mock('@/hooks/useSharedVaultOperations', () => ({ useSharedVaultOperations: () => ops }));
vi.mock('@/contexts/VaultContentContext', () => ({
  useVaultContent: () => ({ publications: [], tags: [], publicationTags: [], pdfAssetsMap: {} }),
  useVaultContentActions: () => content,
}));
vi.mock('@/lib/toast', () => ({ showToast: (t: { title: string; severity?: string }) => { toasts.push(t); } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({ insert: () => Promise.resolve({ error: null }) }) } }));

import { useVaultPaperHandlers } from './useVaultPaperHandlers';
import { setVaultContentSnapshot, hasVaultContentSnapshot } from '@/lib/vaultContentCache';

const user = { id: 'u-1' } as User;
const paper = (id: string) => ({ id, title: id } as Publication);

describe('useVaultPaperHandlers (#266)', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const deletePapers = vi.fn();
  const onRemoveFailed = vi.fn();
  const render = (canEdit = true) => renderHook(() => useVaultPaperHandlers({
    user, vaultId: 'v-1', canEdit, editingPublication: null, setEditingPublication: vi.fn(),
    paperActions: { deletePapers } as never, onRemoveFailed,
  }), { wrapper }).result;

  beforeEach(() => {
    client = new QueryClient();
    Object.values(ops).forEach((f) => f.mockReset());
    Object.values(content).forEach((f) => f.mockReset());
    deletePapers.mockReset(); onRemoveFailed.mockReset();
    toasts.length = 0;
  });

  it('creates a paper by hand with a BibTeX key, and records it', async () => {
    ops.createVaultPublication.mockResolvedValue({ success: true, publication: { id: 'new', title: 'T' } });
    const id = await render().current.handleManualCreate({ title: 'A Paper', authors: ['Ada Lovelace'], year: 2020 });
    expect(id).toBe('new');
    expect(ops.createVaultPublication.mock.calls[0][0].bibtex_key).toBeTruthy();
    expect(content.updateLastActivity).toHaveBeenCalledWith('publication_added', 'u-1');
  });

  it("won't create a paper without edit rights", async () => {
    await expect(render(false).current.handleManualCreate({ title: 'x' })).rejects.toThrow();
    expect(ops.createVaultPublication).not.toHaveBeenCalled();
  });

  it('health check: refuses without edit rights, skips an empty list, reports partial failures', async () => {
    await expect(render(false).current.handleApplyHealthCheckDiffs([{ publicationId: 'p', patch: {} }])).rejects.toThrow();
    const handlers = render().current;
    await handlers.handleApplyHealthCheckDiffs([]);
    expect(ops.updateVaultPublications).not.toHaveBeenCalled();
    ops.updateVaultPublications.mockResolvedValue({ succeeded: ['a'], failed: [{ error: new Error('nope') }] });
    await expect(handlers.handleApplyHealthCheckDiffs([{ publicationId: 'a', patch: {} }, { publicationId: 'b', patch: {} }])).rejects.toThrow();
    expect(toasts.at(-1)).toMatchObject({ title: '1 of 2 updates failed', severity: 'error' });
    expect(content.updateLastActivity).toHaveBeenCalledWith('publication_updated', 'u-1');
    ops.updateVaultPublications.mockResolvedValue({ succeeded: ['a'], failed: [] });
    await handlers.handleApplyHealthCheckDiffs([{ publicationId: 'a', patch: {} }]);
    expect(toasts.at(-1)?.title).toBe('1 publication updated');
  });

  it('removing papers drops them from the content, which stays cached; a failure reloads', async () => {
    setVaultContentSnapshot(client, 'v-1', { any: 1 }, 'u-1');
    deletePapers.mockResolvedValue({ deleted: ['p-1'], failed: false });
    const handlers = render().current;
    await act(() => handlers.removePapers([paper('p-1')]));
    expect(content.removePublications).toHaveBeenCalledWith(['p-1']);
    // The cached content is the vault's live state now: dropping it would blank the vault.
    expect(hasVaultContentSnapshot(client, 'v-1', 'u-1')).toBe(true);
    expect(content.updateLastActivity).toHaveBeenCalledWith('publication_removed', 'u-1');
    expect(onRemoveFailed).not.toHaveBeenCalled();
    deletePapers.mockResolvedValue({ deleted: [], failed: true });
    await act(() => handlers.removePapers([paper('p-2')]));
    expect(onRemoveFailed).toHaveBeenCalled();
  });

  it('tag edits need edit rights', async () => {
    expect(await render(false).current.handleUpdateTag('t', { name: 'x' })).toBeNull();
    expect((await render(false).current.handleDeleteTag('t')).success).toBe(false);
    ops.updateTag.mockResolvedValue({ success: true, tag: { id: 't', name: 'renamed' } });
    expect((await render().current.handleUpdateTag('t', { name: 'renamed' }))?.name).toBe('renamed');
    expect(toasts.at(-1)?.title).toBe('Tag updated ✨');
  });
});
