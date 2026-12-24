import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useBibbiChat } from './useBibbiChat';

const api = vi.hoisted(() => ({
  getConversation: vi.fn(),
  startTurn: vi.fn(),
  runToolCall: vi.fn(),
  approveProposal: vi.fn(),
  rejectProposal: vi.fn(),
  approveProposals: vi.fn(),
}));
vi.mock('@/lib/bibbi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/bibbi')>()), ...api }));
const { BibbiRequestError } = await import('@/lib/bibbi');

const ndjson = (events: unknown[]) => new Response(events.map((e) => JSON.stringify(e)).join('\n') + '\n');
const conversation = { id: 'c1', title: 't', vault_id: 'v1', created_at: '', last_message_at: '', expires_at: '' };

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.getConversation.mockResolvedValue({ conversation, messages: [], proposals: [] });
});

describe('useBibbiChat with a chat just made', () => {
  it("shows a seeded new chat at once, without fetching it", async () => {
    const { seedNewConversation } = await import('@/lib/bibbi');
    seedNewConversation({ ...conversation, id: 'c-new' });
    const { result } = renderHook(() => useBibbiChat('tok', 'c-new'));
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.conversation?.id).toBe('c-new');
    expect(api.getConversation).not.toHaveBeenCalled();
    // only once: opening it again later fetches it
    const again = renderHook(() => useBibbiChat('tok', 'c-new'));
    await waitFor(() => expect(again.result.current.status).toBe('idle'));
    expect(api.getConversation).toHaveBeenCalledTimes(1);
  });
});

describe('useBibbiChat', () => {
  it('runs the tool loop: turn, each tool call, turn again, until bibbi answers', async () => {
    api.startTurn
      .mockResolvedValueOnce(ndjson([{ type: 'start', conversation_id: 'c1' }, { type: 'tool_calls', calls: [{ id: 'call_1', name: 'search_papers', arguments: '{}' }] }, { type: 'done', message_id: 'm2', usage: null }]))
      .mockResolvedValueOnce(ndjson([{ type: 'start', conversation_id: 'c1' }, { type: 'text', delta: 'found [[item:i1]]' }, { type: 'done', message_id: 'm4', usage: null }]));
    api.runToolCall.mockResolvedValue({ tool_call_id: 'call_1', name: 'search_papers', ok: true, summary: 'searching_papers: "maps"' });
    const { result } = renderHook(() => useBibbiChat('tok', 'c1'));
    await waitFor(() => expect(api.getConversation).toHaveBeenCalled());

    await act(async () => { await result.current.send('find maps'); });

    expect(api.startTurn.mock.calls.map((c) => [c[1], c[2]])).toEqual([['c1', 'find maps'], ['c1', null]]);
    expect(api.runToolCall).toHaveBeenCalledWith('tok', 'c1', 'call_1', expect.any(AbortSignal));
    expect(result.current.activity).toEqual(['searching_papers: "maps"']);
    expect(result.current.status).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(api.getConversation.mock.calls.length).toBeGreaterThan(1);
  });

  it('shows an error event from the relay', async () => {
    api.startTurn.mockResolvedValueOnce(ndjson([{ type: 'start', conversation_id: 'c1' }, { type: 'error', code: 'llm_key_rejected', message: 'Your openai key was rejected.' }]));
    const { result } = renderHook(() => useBibbiChat('tok', 'c1'));
    await act(async () => { await result.current.send('hi'); });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toEqual({ code: 'llm_key_rejected', message: 'Your openai key was rejected.' });
  });

  it('runs pending tool calls first when the relay says some are waiting, then sends the message', async () => {
    api.startTurn
      .mockRejectedValueOnce(new BibbiRequestError(409, 'tool_calls_pending', 'pending', { tool_call_ids: ['call_9'] }))
      .mockResolvedValueOnce(ndjson([{ type: 'start', conversation_id: 'c1' }, { type: 'text', delta: 'ok' }, { type: 'done', message_id: 'm', usage: null }]));
    api.runToolCall.mockResolvedValue({ tool_call_id: 'call_9', name: 'list_vaults', ok: true, summary: 'listing_vaults' });
    const { result } = renderHook(() => useBibbiChat('tok', 'c1'));
    await act(async () => { await result.current.send('next question'); });
    expect(api.runToolCall).toHaveBeenCalledWith('tok', 'c1', 'call_9', expect.any(AbortSignal));
    expect(api.startTurn.mock.calls.map((c) => c[2])).toEqual(['next question', 'next question']);
    expect(result.current.status).toBe('idle');
  });

  it('treats a stream that ends without done or error as cut off', async () => {
    api.startTurn.mockResolvedValueOnce(ndjson([{ type: 'start', conversation_id: 'c1' }, { type: 'text', delta: 'half' }]));
    const { result } = renderHook(() => useBibbiChat('tok', 'c1'));
    await act(async () => { await result.current.send('hi'); });
    expect(result.current.error?.code).toBe('stream_cut');
  });

  it('keeps the streamed reasoning until the answer is stored, and times it', async () => {
    api.startTurn.mockResolvedValueOnce(ndjson([{ type: 'start', conversation_id: 'c1' }, { type: 'reasoning', delta: 'hmm' }, { type: 'text', delta: 'answer' }, { type: 'done', message_id: 'm9', usage: null }]));
    const { result } = renderHook(() => useBibbiChat('tok', 'c1'));
    await act(async () => { await result.current.send('think'); });
    expect(result.current.thinkingSeconds.m9).toBeGreaterThanOrEqual(0);
  });

  it('switching to another chat mid-answer never shows the old chat in the new one', async () => {
    const convoB = { ...conversation, id: 'c2', title: 'b' };
    let releaseA: (r: Response) => void = () => {};
    api.startTurn.mockImplementationOnce(async (_t: string, _c: string, _m: string, signal: AbortSignal) => new Promise<Response>((resolve, reject) => {
      releaseA = resolve;
      signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    }));
    let slowA: (v: unknown) => void = () => {};
    api.getConversation.mockImplementation(async (_t: string, id: string) => (id === 'c1'
      ? new Promise((resolve) => { slowA = resolve; })
      : { conversation: convoB, messages: [{ id: 'b1', seq: 1, role: 'user', content: 'from b' }] }));
    const { result, rerender } = renderHook(({ id }) => useBibbiChat('tok', id), { initialProps: { id: 'c1' } });
    let sending: Promise<void> = Promise.resolve();
    act(() => { sending = result.current.send('hi'); });
    rerender({ id: 'c2' });
    await waitFor(() => expect(result.current.conversation?.id).toBe('c2'));
    await act(async () => { slowA({ conversation, messages: [{ id: 'a1', seq: 1, role: 'user', content: 'from a' }] }); releaseA(ndjson([])); await sending; });
    expect(result.current.conversation?.id).toBe('c2');
    expect(result.current.messages.map((m) => m.content)).toEqual(['from b']);
    expect(result.current.status).toBe('idle');
  });

  it('stop() during tool calls cancels the one running and starts none of the rest, nor another turn', async () => {
    api.startTurn.mockResolvedValueOnce(ndjson([{ type: 'start', conversation_id: 'c1' }, { type: 'tool_calls', calls: [{ id: 'call_1', name: 'a', arguments: '{}' }, { id: 'call_2', name: 'b', arguments: '{}' }] }, { type: 'done', message_id: 'm', usage: null }]));
    let toolSignal: AbortSignal | undefined;
    api.runToolCall.mockImplementationOnce((_t: string, _c: string, _id: string, signal: AbortSignal) => {
      toolSignal = signal;
      return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    });
    const { result } = renderHook(() => useBibbiChat('tok', 'c1'));
    let sending: Promise<void> = Promise.resolve();
    act(() => { sending = result.current.send('go'); });
    await waitFor(() => expect(toolSignal).toBeDefined());
    await act(async () => { result.current.stop(); await sending; });
    expect(toolSignal?.aborted).toBe(true);
    expect(api.runToolCall).toHaveBeenCalledTimes(1);
    expect(api.startTurn).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('keeps the chat as it is when the session token refreshes (alt-tab, hourly refresh)', async () => {
    api.getConversation.mockResolvedValue({ conversation, messages: [{ id: 'm1', seq: 1, role: 'user', content: 'hello' }] });
    const { result, rerender } = renderHook(({ token }) => useBibbiChat(token, 'c1'), { initialProps: { token: 'tok-1' } });
    await waitFor(() => expect(result.current.messages).toHaveLength(1));
    const calls = api.getConversation.mock.calls.length;
    rerender({ token: 'tok-2' });
    expect(result.current.status).toBe('idle');
    expect(result.current.messages).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 50));
    expect(api.getConversation.mock.calls.length).toBe(calls);
    api.startTurn.mockResolvedValueOnce(ndjson([{ type: 'start', conversation_id: 'c1' }, { type: 'done', message_id: 'm', usage: null }]));
    await act(async () => { await result.current.send('next'); });
    expect(api.startTurn.mock.calls.at(-1)?.[0]).toBe('tok-2');
  });

  it('keeps the finished answer on screen until its reveal catches up, then settles', async () => {
    api.startTurn.mockResolvedValueOnce(ndjson([{ type: 'start', conversation_id: 'c1' }, { type: 'text', delta: 'a long answer' }, { type: 'done', message_id: 'm7', usage: null }]));
    api.getConversation.mockResolvedValue({ conversation, messages: [{ id: 'm7', seq: 2, role: 'assistant', content: 'a long answer' }] });
    const { result } = renderHook(() => useBibbiChat('tok', 'c1'));
    await act(async () => { await result.current.send('go'); });
    expect(result.current.status).toBe('idle');
    expect(result.current.streamingText).toBe('a long answer');
    expect(result.current.streamingMessageId).toBe('m7');
    act(() => { result.current.settle(); });
    expect(result.current.streamingText).toBe('');
    expect(result.current.streamingMessageId).toBeNull();
  });

  it('stop() aborts the running turn', async () => {
    let seenSignal: AbortSignal | undefined;
    api.startTurn.mockImplementationOnce(async (_t: string, _c: string, _m: string, signal: AbortSignal) => {
      seenSignal = signal;
      return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    });
    const { result } = renderHook(() => useBibbiChat('tok', 'c1'));
    let sending: Promise<void>;
    act(() => { sending = result.current.send('hi'); });
    await waitFor(() => expect(seenSignal).toBeDefined());
    await act(async () => { result.current.stop(); await sending; });
    expect(seenSignal?.aborted).toBe(true);
    expect(result.current.status).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  describe('proposals', () => {
    const pending = (id: string, extra = {}) => ({ id, tool_call_id: `call_${id}`, kind: 'tags', vault_id: 'v1', summary: `s ${id}`, payload: {}, status: 'pending', result: null, error: null, created_at: '', decided_at: null, ...extra });

    it('come from the stored conversation', async () => {
      api.getConversation.mockResolvedValue({ conversation, messages: [], proposals: [pending('p1')] });
      const { result } = renderHook(() => useBibbiChat('tok', 'c1'));
      await waitFor(() => expect(result.current.proposals.map((p) => p.id)).toEqual(['p1']));
    });

    it('a proposal from a tool call shows before the conversation is reloaded', async () => {
      api.startTurn
        .mockResolvedValueOnce(ndjson([{ type: 'start', conversation_id: 'c1' }, { type: 'tool_calls', calls: [{ id: 'call_p1', name: 'propose_tags', arguments: '{}' }] }, { type: 'done', message_id: 'm2', usage: null }]))
        .mockReturnValueOnce(new Promise(() => {}));
      api.runToolCall.mockResolvedValue({ tool_call_id: 'call_p1', name: 'propose_tags', ok: true, summary: 'proposing tags', proposal: pending('p1') });
      const { result } = renderHook(() => useBibbiChat('tok', 'c1'));
      await waitFor(() => expect(api.getConversation).toHaveBeenCalled());
      act(() => { void result.current.send('tag it'); });
      await waitFor(() => expect(result.current.proposals.map((p) => p.id)).toEqual(['p1']));
    });

    it('decide replaces the proposal with what the server answered', async () => {
      api.getConversation.mockResolvedValue({ conversation, messages: [], proposals: [pending('p1'), pending('p2')] });
      api.approveProposal.mockResolvedValue(pending('p1', { status: 'approved' }));
      api.rejectProposal.mockResolvedValue(pending('p2', { status: 'rejected' }));
      const { result } = renderHook(() => useBibbiChat('tok', 'c1'));
      await waitFor(() => expect(result.current.proposals).toHaveLength(2));
      await act(async () => { await result.current.decide('p1', 'approve'); });
      await act(async () => { await result.current.decide('p2', 'reject'); });
      expect(api.approveProposal).toHaveBeenCalledWith('tok', 'p1');
      expect(api.rejectProposal).toHaveBeenCalledWith('tok', 'p2');
      expect(result.current.proposals.map((p) => p.status)).toEqual(['approved', 'rejected']);
      expect(result.current.deciding).toEqual([]);
    });

    it('approve all sends the ids and shows each outcome', async () => {
      api.getConversation.mockResolvedValue({ conversation, messages: [], proposals: [pending('p1'), pending('p2')] });
      api.approveProposals.mockResolvedValue([pending('p1', { status: 'approved' }), pending('p2', { status: 'failed', error: 'that paper isn\'t in this vault' })]);
      const { result } = renderHook(() => useBibbiChat('tok', 'c1'));
      await waitFor(() => expect(result.current.proposals).toHaveLength(2));
      await act(async () => { await result.current.approveAll(['p1', 'p2']); });
      expect(api.approveProposals).toHaveBeenCalledWith('tok', 'c1', ['p1', 'p2']);
      expect(result.current.proposals.map((p) => [p.status, p.error])).toEqual([['approved', null], ['failed', 'that paper isn\'t in this vault']]);
    });

    it('an already decided proposal (another tab) reloads the conversation instead of failing', async () => {
      api.getConversation
        .mockResolvedValueOnce({ conversation, messages: [], proposals: [pending('p1')] })
        .mockResolvedValue({ conversation, messages: [], proposals: [pending('p1', { status: 'approved' })] });
      api.approveProposal.mockRejectedValue(new BibbiRequestError(409, 'proposal_decided', 'That proposal was already approved'));
      const { result } = renderHook(() => useBibbiChat('tok', 'c1'));
      await waitFor(() => expect(result.current.proposals).toHaveLength(1));
      await act(async () => { await result.current.decide('p1', 'approve'); });
      expect(result.current.proposals[0].status).toBe('approved');
      expect(result.current.status).not.toBe('error');
    });

    it('other failures reach the caller and leave the card as it was', async () => {
      api.getConversation.mockResolvedValue({ conversation, messages: [], proposals: [pending('p1')] });
      api.approveProposal.mockRejectedValue(new BibbiRequestError(500, 'internal_error', 'boom'));
      const { result } = renderHook(() => useBibbiChat('tok', 'c1'));
      await waitFor(() => expect(result.current.proposals).toHaveLength(1));
      let caught: unknown;
      await act(async () => { await result.current.decide('p1', 'approve').catch((e) => { caught = e; }); });
      expect((caught as Error).message).toBe('boom');
      expect(result.current.proposals[0].status).toBe('pending');
      expect(result.current.deciding).toEqual([]);
    });
  });
});
