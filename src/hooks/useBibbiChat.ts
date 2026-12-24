import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BibbiRequestError,
  approveProposal,
  approveProposals,
  getConversation,
  takeSeededConversation,
  rejectProposal,
  readNdjson,
  runToolCall,
  startTurn,
  type BibbiMessage,
  type BibbiToolCall,
  type ConversationSummary,
  type Proposal,
} from '@/lib/bibbi';

/** Replaces proposals by id with newer copies, adding any not there yet. */
function mergeProposals(current: Proposal[], incoming: Proposal[]): Proposal[] {
  const byId = new Map(incoming.map((p) => [p.id, p]));
  const merged = current.map((p) => byId.get(p.id) ?? p);
  const known = new Set(current.map((p) => p.id));
  return [...merged, ...incoming.filter((p) => !known.has(p.id))];
}

/** Safety net: turns per message the browser drives (the relay stops offering tools after 8). */
const MAX_TURNS = 12;

export type BibbiChatStatus = 'idle' | 'loading' | 'streaming' | 'running_tools' | 'error';

/**
 * One bibbi conversation (refhub-io/refhub.io#447): its stored messages, and the loop that sends a
 * message, streams bibbi's answer, runs the tool calls it asks for through the API, and continues
 * until bibbi answers. What the server stored is reloaded after every turn, so a reload or a cut
 * stream never leaves the page out of step.
 */
export function useBibbiChat(accessToken: string | undefined, conversationId: string | null) {
  const [conversation, setConversation] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<BibbiMessage[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [deciding, setDeciding] = useState<string[]>([]);
  const [pendingUserText, setPendingUserText] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [streamingReasoning, setStreamingReasoning] = useState('');
  const [finishedCallIds, setFinishedCallIds] = useState<string[]>([]);
  const [status, setStatus] = useState<BibbiChatStatus>('loading');
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [thinkingSeconds, setThinkingSeconds] = useState<Record<string, number>>({});
  // The answer that just finished: kept on screen (the stored copy hidden) until its steady
  // reveal catches up, so the end of an answer never jumps. settle() hands over.
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  // The session token changes on every refresh (alt-tab, hourly): requests read the latest from
  // here, and nothing reloads or resets because of it, only on sign-in/out or another chat.
  const tokenRef = useRef(accessToken);
  tokenRef.current = accessToken;
  const hasToken = Boolean(accessToken);
  const abortRef = useRef<AbortController | null>(null);
  // The chat on screen. A turn or a reload for another chat (the user switched mid-answer) must
  // never write into this one.
  const currentIdRef = useRef(conversationId);
  currentIdRef.current = conversationId;

  const reload = useCallback(async () => {
    if (!tokenRef.current || !conversationId) return;
    const id = conversationId;
    try {
      const data = await getConversation(tokenRef.current, id);
      if (currentIdRef.current !== id) return;
      setConversation(data.conversation);
      setMessages(data.messages);
      setProposals(data.proposals);
    } catch (caught) {
      if (currentIdRef.current !== id) return;
      const e = caught as BibbiRequestError;
      setError({ code: e.code ?? 'request_failed', message: e.message });
      setStatus('error');
    }
  }, [conversationId]);

  useEffect(() => {
    setMessages([]);
    setProposals([]);
    setDeciding([]);
    setConversation(null);
    setFinishedCallIds([]);
    setError(null);
    if (!tokenRef.current || !conversationId) { setStatus('idle'); return; }
    const fresh = takeSeededConversation(conversationId);
    if (fresh) { setConversation(fresh); setStatus('idle'); return () => { abortRef.current?.abort(); }; }
    setStatus('loading');
    let current = true;
    getConversation(tokenRef.current, conversationId)
      .then((data) => { if (current) { setConversation(data.conversation); setMessages(data.messages); setProposals(data.proposals); setStatus('idle'); } })
      .catch((caught: BibbiRequestError) => { if (current) { setError({ code: caught.code ?? 'request_failed', message: caught.message }); setStatus('error'); } });
    return () => { current = false; abortRef.current?.abort(); };
  }, [hasToken, conversationId]);

  const runCalls = useCallback(async (callIds: string[], signal: AbortSignal) => {
    if (!tokenRef.current || !conversationId) return;
    setStatus('running_tools');
    for (const id of callIds) {
      // Stop cancels the call running now and every one after it; the next message closes them
      // on the server as cancelled.
      if (signal.aborted) throw Object.assign(new Error('stopped'), { name: 'AbortError' });
      try {
        const result = await runToolCall(tokenRef.current, conversationId, id, signal);
        setFinishedCallIds((prev) => [...prev, result.tool_call_id]);
        if (result.proposal) { const made = result.proposal; setProposals((prev) => mergeProposals(prev, [made])); }
      } catch (caught) {
        // Already ran (a retry, or another tab): its result is stored, carry on.
        if ((caught as BibbiRequestError).code !== 'tool_call_done') throw caught;
      }
    }
  }, [conversationId]);

  const loop = useCallback(async (firstMessage: string | null) => {
    if (!tokenRef.current || !conversationId) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const myId = conversationId;
    const stale = () => currentIdRef.current !== myId;
    setError(null);
    setFinishedCallIds([]);
    setPendingUserText(firstMessage);
    let message = firstMessage;
    let keepAnswer = false;
    try {
      for (let turn = 0; turn < MAX_TURNS; turn += 1) {
        setStatus('streaming');
        setStreamingText('');
        setStreamingReasoning('');
        setStreamingMessageId(null);
        let response: Response;
        try {
          response = await startTurn(tokenRef.current, conversationId, message, controller.signal);
        } catch (caught) {
          const e = caught as BibbiRequestError;
          if (e.code === 'tool_calls_pending') {
            await runCalls((e.details?.tool_call_ids as string[] | undefined) ?? [], controller.signal);
            continue;
          }
          throw caught;
        }
        message = null;
        let calls: BibbiToolCall[] = [];
        let finished = false;
        let reasoningStart: number | null = null;
        let reasoningEnd: number | null = null;
        for await (const event of readNdjson(response)) {
          if (event.type === 'text') setStreamingText((prev) => prev + event.delta);
          if (event.type === 'reasoning') {
            reasoningStart ??= Date.now();
            reasoningEnd = Date.now();
            setStreamingReasoning((prev) => prev + event.delta);
          }
          if (event.type === 'tool_calls') calls = event.calls;
          if (event.type === 'done') {
            finished = true;
            setStreamingMessageId(event.message_id);
            if (reasoningStart !== null && reasoningEnd !== null) {
              const seconds = Math.max(0, Math.round((reasoningEnd - reasoningStart) / 1000));
              setThinkingSeconds((prev) => ({ ...prev, [event.message_id]: seconds }));
            }
          }
          if (event.type === 'error') {
            setError({ code: event.code, message: event.message });
            setStatus('error');
            return;
          }
        }
        if (!finished) {
          setError({ code: 'stream_cut', message: 'bibbi was cut off. Try again.' });
          setStatus('error');
          return;
        }
        await reload();
        setPendingUserText(null);
        if (!calls.length) { keepAnswer = true; setStatus('idle'); return; }
        setStreamingText('');
        setStreamingReasoning('');
        setStreamingMessageId(null);
        await runCalls(calls.map((c) => c.id), controller.signal);
        if (controller.signal.aborted) throw Object.assign(new Error('stopped'), { name: 'AbortError' });
      }
      setStatus('idle');
    } catch (caught) {
      if (stale()) return;
      if ((caught as Error).name === 'AbortError' || controller.signal.aborted) {
        setStatus('idle');
        return;
      }
      const e = caught as BibbiRequestError;
      setError({ code: e.code ?? 'request_failed', message: e.message || 'Something went wrong' });
      setStatus('error');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (!stale()) {
        setPendingUserText(null);
        if (!keepAnswer) {
          setStreamingText('');
          setStreamingReasoning('');
          setStreamingMessageId(null);
        }
        await reload();
      }
    }
  }, [conversationId, reload, runCalls]);

  /**
   * Runs approve/reject for some proposals and shows the server's answer for each. One already
   * decided (another tab, a double click) reloads the chat to show how it stands; any other
   * failure is thrown for the caller to report, and the cards stay as they were.
   */
  const settleProposals = useCallback(async (ids: string[], run: (token: string) => Promise<Proposal[]>) => {
    if (!tokenRef.current || !conversationId) return;
    const myId = conversationId;
    setDeciding((prev) => [...prev, ...ids]);
    try {
      const updated = await run(tokenRef.current);
      if (currentIdRef.current === myId) setProposals((prev) => mergeProposals(prev, updated));
    } catch (caught) {
      if ((caught as BibbiRequestError).code === 'proposal_decided') { await reload(); return; }
      throw caught;
    } finally {
      setDeciding((prev) => prev.filter((id) => !ids.includes(id)));
    }
  }, [conversationId, reload]);

  const decide = useCallback((id: string, decision: 'approve' | 'reject') =>
    settleProposals([id], async (token) => [await (decision === 'approve' ? approveProposal : rejectProposal)(token, id)]), [settleProposals]);

  const approveAll = useCallback((ids: string[]) =>
    settleProposals(ids, (token) => approveProposals(token, conversationId as string, ids)), [settleProposals, conversationId]);

  const send = useCallback((text: string) => loop(text), [loop]);
  const continueTurn = useCallback(() => loop(null), [loop]);
  const stop = useCallback(() => { abortRef.current?.abort(); }, []);
  const settle = useCallback(() => {
    setStreamingText('');
    setStreamingReasoning('');
    setStreamingMessageId(null);
  }, []);

  return {
    conversation,
    messages,
    proposals,
    deciding,
    decide,
    approveAll,
    pendingUserText,
    streamingText,
    streamingReasoning,
    streamingMessageId,
    settle,
    finishedCallIds,
    status,
    error,
    thinkingSeconds,
    send,
    continueTurn,
    stop,
    reload,
  };
}
