// The consent page's calls to refhub's OAuth server (refhub-io/.netlify#102). A chat app (claude.ai,
// ChatGPT) sends the browser to /oauth/consent?request=…; the signed-in user approves it with scopes
// and vaults, and the app gets an API key with exactly those, or denies it.
import { getBackendApiBaseUrl, type ApiKeyScope } from './apiKeys';

export interface OAuthRequest {
  id: string;
  /** Whatever the app registered with: never trusted on its own. */
  clientName: string;
  /** Where the browser goes back to: the app's real identity. */
  redirectHost: string;
  /** The return host is a known chat app's (claude.ai, chatgpt.com). */
  verified: boolean;
  status: 'pending' | 'approved' | 'denied' | 'exchanged' | 'expired';
  expiresAt: string | null;
}

export class OAuthConsentError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = 'OAuthConsentError';
  }
}

async function call<T>(accessToken: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${getBackendApiBaseUrl()}/oauth/requests/${path}`, {
    method: body === undefined && !path.includes('/') ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = payload?.error ?? {};
    throw new OAuthConsentError(response.status, error.code ?? 'request_failed', error.message ?? `The request failed (${response.status})`);
  }
  return payload.data as T;
}

/** Only ever send the browser to a web address the API gave. */
function safeRedirect(url: unknown): string {
  try {
    const parsed = new URL(String(url));
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch { /* falls through */ }
  throw new OAuthConsentError(500, 'bad_redirect', "The app's return address isn't a web address");
}

export async function getOAuthRequest(accessToken: string, id: string): Promise<OAuthRequest> {
  const data = await call<{ id: string; client_name: string; redirect_host: string; verified?: boolean; status: OAuthRequest['status']; expires_at?: string }>(accessToken, encodeURIComponent(id));
  return { id: data.id, clientName: data.client_name, redirectHost: data.redirect_host, verified: data.verified === true, status: data.status, expiresAt: data.expires_at ?? null };
}

export async function approveOAuthRequest(accessToken: string, id: string, choice: { scopes: ApiKeyScope[]; vaultIds: string[] }): Promise<string> {
  const data = await call<{ redirect_url: string }>(accessToken, `${encodeURIComponent(id)}/approve`, { scopes: choice.scopes, vault_ids: choice.vaultIds });
  return safeRedirect(data.redirect_url);
}

export async function denyOAuthRequest(accessToken: string, id: string): Promise<string> {
  const data = await call<{ redirect_url: string }>(accessToken, `${encodeURIComponent(id)}/deny`);
  return safeRedirect(data.redirect_url);
}

/** Leaves refhub for the app's return address (a function so tests can stand in for it). */
export function sendBrowserTo(url: string) {
  window.location.assign(url);
}
