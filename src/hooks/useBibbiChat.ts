import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BibbiRequestError,
  getConversation,
  readNdjson,
  runToolCall,
  startTurn,
  type BibbiMessage,
  type BibbiToolCall,
  type ConversationSummary,
} from '@/lib/bibbi';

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
  const [pendingUserText, setPendingUserText] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [streamingReasoning, setStreamingReasoning] = useState('');
  const [activity, setActivity] = useState<string[]>([]);
  const [status, setStatus] = useState<BibbiChatStatus>('loading');
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [thinkingSeconds, setThinkingSeconds] = useState<Record<string, number>>({});
  const abortRef = useRef<AbortController | null>(null);
  // The chat on screen. A turn or a reload for another chat (the user switched mid-answer) must
  // never write into this one.
  const currentIdRef = useRef(conversationId);
  currentIdRef.current = conversationId;

  const reload = useCallback(async () => {
    if (!accessToken || !conversationId) return;
    const id = conversationId;
    try {
      const data = await getConversation(accessToken, id);
      if (currentIdRef.current !== id) return;
      setConversation(data.conversation);
      setMessages(data.messages);
    } catch (caught) {
      if (currentIdRef.current !== id) return;
      const e = caught as BibbiRequestError;
      setError({ code: e.code ?? 'request_failed', message: e.message });
      setStatus('error');
    }
  }, [accessToken, conversationId]);

  useEffect(() => {
    setMessages([]);
    setConversation(null);
    setActivity([]);
    setError(null);
    if (!accessToken || !conversationId) { setStatus('idle'); return; }
    setStatus('loading');
    let current = true;
    getConversation(accessToken, conversationId)
      .then((data) => { if (current) { setConversation(data.conversation); setMessages(data.messages); setStatus('idle'); } })
      .catch((caught: BibbiRequestError) => { if (current) { setError({ code: caught.code ?? 'request_failed', message: caught.message }); setStatus('error'); } });
    return () => { current = false; abortRef.current?.abort(); };
  }, [accessToken, conversationId]);

  const runCalls = useCallback(async (callIds: string[], signal: AbortSignal) => {
    if (!accessToken || !conversationId) return;
    setStatus('running_tools');
    for (const id of callIds) {
      // Stop cancels the call running now and every one after it; the next message closes them
      // on the server as cancelled.
      if (signal.aborted) throw Object.assign(new Error('stopped'), { name: 'AbortError' });
      try {
        const result = await runToolCall(accessToken, conversationId, id, signal);
        setActivity((prev) => [...prev, result.summary]);
      } catch (caught) {
        // Already ran (a retry, or another tab): its result is stored, carry on.
        if ((caught as BibbiRequestError).code !== 'tool_call_done') throw caught;
      }
    }
  }, [accessToken, conversationId]);

  const loop = useCallback(async (firstMessage: string | null) => {
    if (!accessToken || !conversationId) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const myId = conversationId;
    const stale = () => currentIdRef.current !== myId;
    setError(null);
    setActivity([]);
    setPendingUserText(firstMessage);
    let message = firstMessage;
    try {
      for (let turn = 0; turn < MAX_TURNS; turn += 1) {
        setStatus('streaming');
        setStreamingText('');
        setStreamingReasoning('');
        let response: Response;
        try {
          response = await startTurn(accessToken, conversationId, message, controller.signal);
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
        setStreamingText('');
        setStreamingReasoning('');
        if (!calls.length) { setStatus('idle'); return; }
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
        setStreamingText('');
        setStreamingReasoning('');
        await reload();
      }
    }
  }, [accessToken, conversationId, reload, runCalls]);

  const send = useCallback((text: string) => loop(text), [loop]);
  const continueTurn = useCallback(() => loop(null), [loop]);
  const stop = useCallback(() => { abortRef.current?.abort(); }, []);

  return {
    conversation,
    messages,
    pendingUserText,
    streamingText,
    streamingReasoning,
    activity,
    status,
    error,
    thinkingSeconds,
    send,
    continueTurn,
    stop,
    reload,
  };
}
