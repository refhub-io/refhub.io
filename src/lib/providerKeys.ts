import { getBackendApiBaseUrl } from '@/lib/apiKeys';

import type { LlmProvider } from '@/lib/bibbi';

/** The discovery providers a user can bring their own key for (refhub-io/.netlify#31). */
export type DiscoveryProvider = 'semantic_scholar' | 'openalex';
export const DISCOVERY_PROVIDERS: DiscoveryProvider[] = ['semantic_scholar', 'openalex'];
/** Every provider a key can be saved for: discovery, and bibbi's LLM providers (refhub.io#447). */
export type KeyProvider = DiscoveryProvider | LlmProvider;
const KEY_PROVIDERS: KeyProvider[] = ['semantic_scholar', 'openalex', 'openai', 'mistral', 'deepseek', 'gemini', 'custom'];

export interface ProviderKeyStatus {
  /** The key's last four characters (null for a custom endpoint saved without a key); the key itself is never sent back. */
  hint: string | null;
  /** The custom endpoint's https base URL; null for every other provider. */
  baseUrl?: string | null;
  status: 'ok' | 'failing';
  /** Why it's failing: 'rejected' by the provider, or 'rate_limited' (its own limit). */
  lastError: string | null;
  lastUsedAt: string | null;
  updatedAt: string | null;
}

export interface ProviderKeys {
  /** False when the server isn't set up for users' own keys: everyone uses the shared ones. */
  available: boolean;
  keys: Record<KeyProvider, ProviderKeyStatus | null>;
}

export class ProviderKeyRequestError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = 'ProviderKeyRequestError';
  }
}

async function request(accessToken: string, path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(`${getBackendApiBaseUrl()}/provider-keys${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  const payload = await response.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
  if (!response.ok) {
    throw new ProviderKeyRequestError(
      response.status,
      payload?.error?.code ?? 'request_failed',
      payload?.error?.message ?? `provider key request failed (${response.status})`,
    );
  }
  return payload;
}

const mapKey = (raw: Record<string, unknown> | null | undefined): ProviderKeyStatus | null => (raw
  ? {
    hint: raw.hint === null || raw.hint === undefined ? null : String(raw.hint),
    baseUrl: typeof raw.base_url === 'string' ? raw.base_url : null,
    status: raw.status === 'failing' ? 'failing' : 'ok',
    lastError: typeof raw.last_error === 'string' ? raw.last_error : null,
    lastUsedAt: typeof raw.last_used_at === 'string' ? raw.last_used_at : null,
    updatedAt: typeof raw.updated_at === 'string' ? raw.updated_at : null,
  }
  : null);

export async function fetchProviderKeys(accessToken: string): Promise<ProviderKeys> {
  const payload = await request(accessToken, '') as { data?: { available?: boolean; keys?: Record<string, Record<string, unknown> | null> } };
  const keys = payload?.data?.keys ?? {};
  return {
    available: Boolean(payload?.data?.available),
    keys: Object.fromEntries(KEY_PROVIDERS.map((p) => [p, mapKey(keys[p])])) as Record<KeyProvider, ProviderKeyStatus | null>,
  };
}

/** Checks the key with the provider, then saves it. Throws ProviderKeyRequestError when refused. */
export async function saveProviderKey(accessToken: string, provider: KeyProvider, apiKey: string, baseUrl?: string): Promise<ProviderKeyStatus> {
  const body = baseUrl !== undefined ? { base_url: baseUrl, ...(apiKey ? { api_key: apiKey } : {}) } : { api_key: apiKey };
  const payload = await request(accessToken, `/${provider}`, { method: 'POST', body: JSON.stringify(body) }) as { data?: Record<string, unknown> };
  return mapKey(payload?.data) as ProviderKeyStatus;
}

export async function deleteProviderKey(accessToken: string, provider: KeyProvider): Promise<void> {
  await request(accessToken, `/${provider}`, { method: 'DELETE' });
}
