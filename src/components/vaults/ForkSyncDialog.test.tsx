import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ForkSyncReview } from '@/lib/forkSync';

const lib = vi.hoisted(() => ({ loadForkSyncSnapshot: vi.fn(), computeForkSyncReview: vi.fn(), applyForkSync: vi.fn() }));
vi.mock('@/lib/forkSync', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/forkSync')>()), ...lib }));
const { ForkSyncDialog } = await import('./ForkSyncDialog');

const review: ForkSyncReview = {
  changed: [{
    forkPaperId: 'f1', canon: 'c1', title: 'FlashAttention',
    fields: [
      { field: 'journal', baseline: 'NeurIPS', original: 'NeurIPS 2022', yours: 'NeurIPS', bothChanged: false, uncertain: false, seen: 's-journal' },
      { field: 'abstract', baseline: 'a', original: 'b', yours: 'mine', bothChanged: true, uncertain: false, seen: 's-abstract' },
    ],
    tags: { added: ['area › maps'], removed: ['old'] },
  }],
  added: [{ canon: 'c3', title: 'Ring Attention', year: 2023, authors: ['Liu'], tags: [], relations: 1 }],
  removed: [{ forkPaperId: 'f2', title: 'Linformer' }],
  relations: [
    { fromCanon: 'c1', toCanon: 'c2', fromTitle: 'FlashAttention', toTitle: 'Linformer', type: 'extends', previousType: 'cites', op: 'retype', yoursChanged: false },
    { fromCanon: 'c2', toCanon: 'c1', fromTitle: 'Linformer', toTitle: 'FlashAttention', type: 'cites', op: 'remove', yoursChanged: false },
  ],
  total: 8,
};
const open = () => render(<ForkSyncDialog open onOpenChange={() => {}} forkVaultId="fork" originalVaultId="orig" originalLabel="alex:transformers" onApplied={() => {}} />);
const done = { applied: { fields: 1, tags: 2, papers_added: 1, papers_removed: 0, relations: 1 }, rejected: 3, stale: 0 };

beforeEach(() => {
  for (const fn of Object.values(lib)) fn.mockReset();
  lib.loadForkSyncSnapshot.mockResolvedValue({});
  lib.computeForkSyncReview.mockReturnValue(review);
  lib.applyForkSync.mockResolvedValue(done);
});

describe('ForkSyncDialog', () => {
  it('ticks what the original changed, leaves your own edits, removals of papers and of links unticked, and sends no values', async () => {
    open();
    expect(await screen.findByText('// sync from alex:transformers')).toBeTruthy();
    expect(screen.getByText('// you changed this too')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /apply 5 · reject 3/ }));
    const [forkId, decisions] = lib.applyForkSync.mock.calls[0];
    expect(forkId).toBe('fork');
    expect(decisions.fields).toEqual([
      { vault_publication_id: 'f1', field: 'journal', accept: true, seen: 's-journal' },
      { vault_publication_id: 'f1', field: 'abstract', accept: false, seen: 's-abstract' },
    ]);
    expect(decisions.tags).toEqual([
      { vault_publication_id: 'f1', path: 'area › maps', op: 'add', accept: true },
      { vault_publication_id: 'f1', path: 'old', op: 'remove', accept: true },
    ]);
    expect(decisions.papers_added).toEqual([{ canon: 'c3', accept: true }]);
    expect(decisions.papers_removed).toEqual([{ vault_publication_id: 'f2', accept: false }]);
    expect(decisions.relations).toEqual([
      { from_canon: 'c1', to_canon: 'c2', type: 'extends', op: 'retype', accept: true },
      { from_canon: 'c2', to_canon: 'c1', type: 'cites', op: 'remove', accept: false },
    ]);
    expect(await screen.findByText(/1 field · 2 tags · 1 paper added · 1 link/)).toBeTruthy();
  });

  it('lets you tick a removed paper to remove it, and untick a section at once', async () => {
    open();
    await userEvent.click(await screen.findByRole('checkbox', { name: 'remove Linformer from your fork' }));
    await userEvent.click(screen.getByRole('button', { name: 'none in changed' }));
    await userEvent.click(screen.getByRole('button', { name: /apply/ }));
    const decisions = lib.applyForkSync.mock.calls[0][1];
    expect(decisions.papers_removed).toEqual([{ vault_publication_id: 'f2', accept: true }]);
    expect(decisions.fields.every((f: { accept: boolean }) => !f.accept)).toBe(true);
    expect(decisions.tags.every((t: { accept: boolean }) => !t.accept)).toBe(true);
  });

  it("leaves uncertain fields and links the fork changed itself unticked, with a note", async () => {
    lib.computeForkSyncReview.mockReturnValue({
      changed: [{ forkPaperId: 'f1', canon: 'c1', title: 'P', tags: { added: [], removed: [] },
        fields: [{ field: 'title', baseline: 'a', original: 'b', yours: 'a', bothChanged: false, uncertain: true, seen: 's' }] }],
      added: [], removed: [],
      relations: [{ fromCanon: 'c1', toCanon: 'c2', fromTitle: 'P', toTitle: 'Q', type: 'extends', previousType: 'related', op: 'retype', yoursChanged: true }],
      total: 2,
    });
    open();
    expect(await screen.findByText(/first sync: this may be your own edit/)).toBeTruthy();
    expect(screen.getByText(/you changed this link/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /apply 0 · reject 2/ }));
    const decisions = lib.applyForkSync.mock.calls[0][1];
    expect(decisions.fields[0].accept).toBe(false);
    expect(decisions.relations[0].accept).toBe(false);
  });

  it('says when changes were out of date and skipped', async () => {
    lib.applyForkSync.mockResolvedValue({ ...done, stale: 2 });
    open();
    await userEvent.click(await screen.findByRole('button', { name: /apply/ }));
    expect(await screen.findByText('// 2 changes were out of date and were skipped; run sync again')).toBeTruthy();
  });

  it('says when there is nothing new', async () => {
    lib.computeForkSyncReview.mockReturnValue({ changed: [], added: [], removed: [], relations: [], total: 0 });
    open();
    expect(await screen.findByText('// nothing new since your last sync')).toBeTruthy();
  });

  it("says when the original can't be read any more", async () => {
    lib.loadForkSyncSnapshot.mockRejectedValue(new Error('original_unavailable'));
    open();
    expect(await screen.findByText("// the original isn't available any more")).toBeTruthy();
  });

  it('keeps the review open with an error when applying fails', async () => {
    lib.applyForkSync.mockRejectedValue(new Error('boom'));
    open();
    await userEvent.click(await screen.findByRole('button', { name: /apply/ }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('boom'));
    expect(screen.getByRole('button', { name: /apply/ })).toBeTruthy();
  });
});
