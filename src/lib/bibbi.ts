import { getBackendApiBaseUrl } from '@/lib/apiKeys';

/**
 * bibbi, refhub's research assistant (refhub-io/refhub.io#447): the API's settings, conversations
 * and tool-call routes, and the streaming relay at /bibbi/turn. Every call takes the signed-in
 * session's access token; the user's LLM key never reaches the browser.
 */

/** A preset, or 'custom': the user's one OpenAI-compatible endpoint (https, set with its URL). */
export type LlmProvider = 'openai' | 'mistral' | 'deepseek' | 'gemini' | 'custom';
export const LLM_PROVIDERS: LlmProvider[] = ['openai', 'mistral', 'deepseek', 'gemini', 'custom'];

export interface BibbiSettings {
  provider: LlmProvider;
  model: string;
  /** null is the model's default. */
  reasoning_effort: string | null;
}

export interface ConversationSummary {
  id: string;
  title: string;
  vault_id: string | null;
  created_at: string;
  last_message_at: string;
  expires_at: string;
}

export interface BibbiToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface BibbiMessage {
  id: string;
  seq: number;
  role: 'user' | 'assistant' | 'tool';
  content: string;
  reasoning?: string | null;
  tool_calls?: BibbiToolCall[] | null;
  tool_call_id?: string | null;
  tool_name?: string | null;
  usage?: { prompt_tokens: number; completion_tokens: number } | null;
  created_at?: string;
}

export type ProposalKind = 'tags' | 'relation' | 'inbox' | 'note' | 'paper_state' | 'sections' | 'visibility';
export type ProposalStatus = 'pending' | 'approved' | 'rejected' | 'failed';

/** A change bibbi suggested. Nothing happens until the user approves it. */
export interface Proposal {
  id: string;
  tool_call_id: string;
  kind: ProposalKind;
  /** null for an inbox capture. */
  vault_id: string | null;
  summary: string;
  payload: Record<string, unknown>;
  status: ProposalStatus;
  result: unknown;
  error: string | null;
  created_at: string;
  decided_at: string | null;
}

export type TurnEvent =
  | { type: 'start'; conversation_id: string }
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string }
  | { type: 'tool_calls'; calls: BibbiToolCall[] }
  | { type: 'done'; message_id: string; usage: { prompt_tokens: number; completion_tokens: number } | null }
  | { type: 'error'; code: string; message: string };

export class BibbiRequestError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: Record<string, unknown>) {
    super(message);
    this.name = 'BibbiRequestError';
  }
}

/** The relay is its own function beside the API: <backend>/bibbi/turn, not under /api/v1. */
export const bibbiTurnUrl = () => getBackendApiBaseUrl().replace(/\/api\/v1$/, '') + '/bibbi/turn';

const authHeaders = (accessToken: string, json: boolean): Record<string, string> => ({
  Authorization: `Bearer ${accessToken}`,
  ...(json ? { 'Content-Type': 'application/json' } : {}),
});

async function errorFrom(response: Response): Promise<BibbiRequestError> {
  const payload = await response.json().catch(() => null) as { error?: { code?: string; message?: string; details?: Record<string, unknown> } } | null;
  return new BibbiRequestError(
    response.status,
    payload?.error?.code ?? 'request_failed',
    payload?.error?.message ?? `bibbi request failed (${response.status})`,
    payload?.error?.details,
  );
}

async function request<T>(accessToken: string, path: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<{ data: T; meta?: Record<string, unknown> }> {
  const response = await fetch(`${getBackendApiBaseUrl()}${path}`, {
    method: init?.method ?? 'GET',
    signal: init?.signal,
    headers: authHeaders(accessToken, init?.body !== undefined),
    ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  if (!response.ok) throw await errorFrom(response);
  return await response.json() as { data: T; meta?: Record<string, unknown> };
}

export async function fetchBibbiSettings(accessToken: string): Promise<{ settings: BibbiSettings | null; reasoningEfforts: Record<LlmProvider, string[]> }> {
  const payload = await request<BibbiSettings | null>(accessToken, '/bibbi/settings');
  return { settings: payload.data, reasoningEfforts: (payload.meta?.reasoning_efforts ?? {}) as Record<LlmProvider, string[]> };
}

export async function saveBibbiSettings(accessToken: string, settings: BibbiSettings): Promise<BibbiSettings> {
  return (await request<BibbiSettings>(accessToken, '/bibbi/settings', { method: 'PUT', body: settings })).data;
}

export async function fetchBibbiModels(accessToken: string, provider: LlmProvider): Promise<string[]> {
  return (await request<{ models: string[] }>(accessToken, `/bibbi/models?provider=${encodeURIComponent(provider)}`)).data.models;
}

export async function listConversations(accessToken: string): Promise<ConversationSummary[]> {
  return (await request<ConversationSummary[]>(accessToken, '/bibbi/conversations')).data;
}

export async function createConversation(accessToken: string, vaultId: string | null): Promise<ConversationSummary> {
  return (await request<ConversationSummary>(accessToken, '/bibbi/conversations', { method: 'POST', body: { vault_id: vaultId } })).data;
}

export async function getConversation(accessToken: string, id: string): Promise<{ conversation: ConversationSummary; messages: BibbiMessage[]; proposals: Proposal[] }> {
  const data = (await request<{ conversation: ConversationSummary; messages: BibbiMessage[]; proposals?: Proposal[] }>(accessToken, `/bibbi/conversations/${encodeURIComponent(id)}`)).data;
  return { ...data, proposals: data.proposals ?? [] };
}

/** Renames one of the user's chats (1–120 characters, trimmed by the API). */
export async function renameConversation(accessToken: string, id: string, title: string): Promise<ConversationSummary> {
  return (await request<ConversationSummary>(accessToken, `/bibbi/conversations/${encodeURIComponent(id)}`, { method: 'PATCH', body: { title } })).data;
}

// A chat just made is known to be empty: the page that made it hands it over here, so opening it
// doesn't fetch it again. Taken once.
const seeded = new Map<string, ConversationSummary>();

export function seedNewConversation(conversation: ConversationSummary): void {
  seeded.set(conversation.id, conversation);
}

export function takeSeededConversation(id: string): ConversationSummary | null {
  const conversation = seeded.get(id) ?? null;
  seeded.delete(id);
  return conversation;
}

export async function deleteConversation(accessToken: string, id: string): Promise<void> {
  await request(accessToken, `/bibbi/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export interface ToolCallResult { tool_call_id: string; name: string; ok: boolean; summary: string; proposal?: Proposal }

export async function runToolCall(accessToken: string, conversationId: string, callId: string, signal?: AbortSignal): Promise<ToolCallResult> {
  return (await request<ToolCallResult>(
    accessToken,
    `/bibbi/conversations/${encodeURIComponent(conversationId)}/tool-calls/${encodeURIComponent(callId)}`,
    { method: 'POST', body: {}, signal },
  )).data;
}

export async function approveProposal(accessToken: string, id: string): Promise<Proposal> {
  return (await request<Proposal>(accessToken, `/bibbi/proposals/${encodeURIComponent(id)}/approve`, { method: 'POST', body: {} })).data;
}

export async function rejectProposal(accessToken: string, id: string): Promise<Proposal> {
  return (await request<Proposal>(accessToken, `/bibbi/proposals/${encodeURIComponent(id)}/reject`, { method: 'POST', body: {} })).data;
}

/** Approves several in order: each comes back with its own outcome; ones already decided as they stand. */
export async function approveProposals(accessToken: string, conversationId: string, ids: string[]): Promise<Proposal[]> {
  return (await request<Proposal[]>(accessToken, `/bibbi/conversations/${encodeURIComponent(conversationId)}/proposals/approve`, { method: 'POST', body: { proposal_ids: ids } })).data;
}

/** Downloads a conversation as markdown or json. */
export async function downloadConversation(accessToken: string, id: string, format: 'markdown' | 'json'): Promise<void> {
  const response = await fetch(`${getBackendApiBaseUrl()}/bibbi/conversations/${encodeURIComponent(id)}/export?format=${format}`, {
    headers: authHeaders(accessToken, false),
  });
  if (!response.ok) throw await errorFrom(response);
  const disposition = response.headers.get('content-disposition') ?? '';
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `bibbi-chat.${format === 'json' ? 'json' : 'md'}`;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  // Revoking at once can cancel the download in Firefox and Safari.
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** Starts a turn: the streaming response, or a BibbiRequestError for a refusal before streaming. */
export async function startTurn(accessToken: string, conversationId: string, message: string | null, signal?: AbortSignal): Promise<Response> {
  const response = await fetch(bibbiTurnUrl(), {
    method: 'POST',
    headers: authHeaders(accessToken, true),
    body: JSON.stringify(message === null ? { conversation_id: conversationId } : { conversation_id: conversationId, message }),
    signal,
  });
  if (!response.ok) throw await errorFrom(response);
  return response;
}

/** The relay's NDJSON events, one per line, whatever the chunking. */
export async function* readNdjson(response: Response): AsyncGenerator<TurnEvent> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) yield JSON.parse(line) as TurnEvent;
    }
  }
  const rest = (buffer + decoder.decode()).trim();
  if (rest) yield JSON.parse(rest) as TurnEvent;
}
