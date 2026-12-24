import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BibbiChatStatus } from './useBibbiChat';

const api = vi.hoisted(() => ({ listConversations: vi.fn(), renameConversation: vi.fn() }));
vi.mock('@/lib/bibbi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/bibbi')>()), ...api }));
const { useBibbiChatList } = await import('./useBibbiChatList');

const chat = (id: string, title = id) => ({ id, title, vault_id: null, created_at: '', last_message_at: '', expires_at: '' });

beforeEach(() => {
  api.listConversations.mockReset().mockResolvedValue([chat('c1'), chat('c2')]);
  api.renameConversation.mockReset();
});

describe('useBibbiChatList', () => {
  it('loads the list once, not again when a chat finishes loading, and again when a turn ends', async () => {
    const { result, rerender } = renderHook(({ status }: { status: BibbiChatStatus }) => useBibbiChatList('tok', status), { initialProps: { status: 'loading' } });
    await waitFor(() => expect(result.current.conversations?.length).toBe(2));
    rerender({ status: 'idle' });
    rerender({ status: 'loading' });
    rerender({ status: 'idle' });
    await act(async () => {});
    expect(api.listConversations).toHaveBeenCalledTimes(1);
    rerender({ status: 'streaming' });
    rerender({ status: 'running_tools' });
    rerender({ status: 'idle' });
    await waitFor(() => expect(api.listConversations).toHaveBeenCalledTimes(2));
  });

  it('renames through the API and shows the new name in the list', async () => {
    api.renameConversation.mockResolvedValue(chat('c2', 'maps vs charts'));
    const { result } = renderHook(() => useBibbiChatList('tok', 'idle'));
    await waitFor(() => expect(result.current.conversations?.length).toBe(2));
    await act(async () => { await result.current.rename('c2', 'maps vs charts'); });
    expect(api.renameConversation).toHaveBeenCalledWith('tok', 'c2', 'maps vs charts');
    expect(result.current.conversations?.find((c) => c.id === 'c2')?.title).toBe('maps vs charts');
  });

  it('does nothing without a token', async () => {
    renderHook(() => useBibbiChatList(undefined, 'idle'));
    await act(async () => {});
    expect(api.listConversations).not.toHaveBeenCalled();
  });
});
