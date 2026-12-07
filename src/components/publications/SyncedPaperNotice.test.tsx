import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

// vault_publication_sync_source's answer, and detach_vault_publication's (#298).
let source: unknown = { synced: true, owner: { display_name: 'Alex Chen', username: 'alex_chen' } };
let detachAnswer: { data: unknown; error: unknown } = { data: { id: 'copy-1', detached_at: '2026-12-07T10:00:00Z', original_publication_id: 'mine-1' }, error: null };
const calls: { fn: string; args: unknown }[] = [];
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (fn: string, args: unknown) => {
      calls.push({ fn, args });
      if (fn === 'vault_publication_sync_source') return Promise.resolve({ data: source, error: null });
      if (fn === 'detach_vault_publication') return Promise.resolve(detachAnswer);
      throw new Error(`unexpected ${fn}`);
    },
  },
}));
const mockHandleError = vi.fn();
vi.mock('@/lib/toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/toast')>()),
  showToast: vi.fn(),
  handleError: (...args: unknown[]) => { mockHandleError(...args); return ''; },
}));

import { SyncedPaperNotice } from './SyncedPaperNotice';

describe('SyncedPaperNotice (#298)', () => {
  beforeEach(() => {
    calls.length = 0;
    mockHandleError.mockReset();
    source = { synced: true, owner: { display_name: 'Alex Chen', username: 'alex_chen' } };
    detachAnswer = { data: { id: 'copy-1', detached_at: '2026-12-07T10:00:00Z', original_publication_id: 'mine-1' }, error: null };
  });

  it('shows nothing for a paper that follows nobody', async () => {
    source = { synced: false, owner: null };
    const { container } = render(<SyncedPaperNotice publicationId="copy-1" onDetached={vi.fn()} />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(container.textContent).toBe('');
  });

  it("says whose paper it follows, and detaches only after confirming", async () => {
    const onDetached = vi.fn();
    render(<SyncedPaperNotice publicationId="copy-1" onDetached={onDetached} />);
    expect(await screen.findByText(/synced_with Alex Chen/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /detach/ }));
    expect(await screen.findByText('detach_paper?')).toBeInTheDocument();
    expect(calls.some((c) => c.fn === 'detach_vault_publication')).toBe(false);
    fireEvent.click(screen.getAllByRole('button', { name: /^detach$/ }).at(-1)!);
    await waitFor(() => expect(onDetached).toHaveBeenCalledWith({ detached_at: '2026-12-07T10:00:00Z', original_publication_id: 'mine-1' }));
    expect(calls.find((c) => c.fn === 'detach_vault_publication')?.args).toEqual({ p_vault_publication_id: 'copy-1' });
    await waitFor(() => expect(screen.queryByText(/synced_with/)).toBeNull());
  });

  it('shows why a detach failed, and keeps the notice', async () => {
    detachAnswer = { data: null, error: { message: "this paper can't be detached" } };
    const onDetached = vi.fn();
    render(<SyncedPaperNotice publicationId="copy-1" onDetached={onDetached} />);
    fireEvent.click(await screen.findByRole('button', { name: /detach/ }));
    fireEvent.click(screen.getAllByRole('button', { name: /^detach$/ }).at(-1)!);
    await waitFor(() => expect(mockHandleError).toHaveBeenCalledWith({ message: "this paper can't be detached" }, 'detaching the paper'));
    expect(onDetached).not.toHaveBeenCalled();
    expect(screen.getByText(/synced_with/)).toBeInTheDocument();
  });
});
