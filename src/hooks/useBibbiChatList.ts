import { useCallback, useEffect, useRef, useState } from 'react';
import { listConversations, renameConversation, type ConversationSummary } from '@/lib/bibbi';
import type { BibbiChatStatus } from './useBibbiChat';

const BUSY = new Set<BibbiChatStatus>(['streaming', 'running_tools']);

/**
 * The user's bibbi chats for the switcher. Loaded once when the page opens, then again only when a
 * turn ends (a first message names a chat and moves it to the top): opening or switching chats
 * doesn't fetch the list again.
 */
export function useBibbiChatList(accessToken: string | undefined, status: BibbiChatStatus) {
  // null until the first list arrives, so the switcher says "loading", not "no chats yet".
  const [conversations, setConversations] = useState<ConversationSummary[] | null>(null);
  const tokenRef = useRef(accessToken);
  tokenRef.current = accessToken;
  const hasToken = Boolean(accessToken);

  const refresh = useCallback(async () => {
    if (!tokenRef.current) return;
    try { setConversations(await listConversations(tokenRef.current)); } catch { /* the list stays as it was */ }
  }, []);

  useEffect(() => { if (hasToken) void refresh(); }, [hasToken, refresh]);

  const previous = useRef(status);
  useEffect(() => {
    const was = previous.current;
    previous.current = status;
    if (BUSY.has(was) && !BUSY.has(status)) void refresh();
  }, [status, refresh]);

  const add = useCallback((conversation: ConversationSummary) => {
    setConversations((prev) => [conversation, ...(prev ?? []).filter((c) => c.id !== conversation.id)]);
  }, []);
  const remove = useCallback((id: string) => {
    setConversations((prev) => (prev ?? []).filter((c) => c.id !== id));
  }, []);
  const rename = useCallback(async (id: string, title: string) => {
    if (!tokenRef.current) return;
    const renamed = await renameConversation(tokenRef.current, id, title);
    setConversations((prev) => (prev ?? []).map((c) => (c.id === id ? { ...c, ...renamed } : c)));
  }, []);

  return { conversations, refresh, add, remove, rename };
}
