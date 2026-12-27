// The consent page's calls to refhub's OAuth server (refhub-io/.netlify#102): read a chat app's sign-in
// request, approve it with scopes and vaults, or deny it. Errors surface with the API's message.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { approveOAuthRequest, denyOAuthRequest, getOAuthRequest, OAuthConsentError } from './oauthConsent';

const ID = '00000000-0000-4000-8000-000000000001';
const reply = (status: number, body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
afterEach(() => vi.unstubAllGlobals());

describe('oauthConsent', () => {
  it('reads the request with the session token', async () => {
    const fetchMock = reply(200, { data: { id: ID, client_name: 'Claude', redirect_host: 'claude.ai', verified: true, status: 'pending', expires_at: '2027-01-01T00:00:00Z' }, meta: {} });
    vi.stubGlobal('fetch', fetchMock);
    const request = await getOAuthRequest('jwt', ID);
    expect(request).toEqual({ id: ID, clientName: 'Claude', redirectHost: 'claude.ai', verified: true, status: 'pending', expiresAt: '2027-01-01T00:00:00Z' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(new RegExp(`/api/v1/oauth/requests/${ID}$`));
    expect(init.headers.Authorization).toBe('Bearer jwt');
  });

  it('approves with scopes and vaults and answers where to send the browser', async () => {
    const fetchMock = reply(200, { data: { redirect_url: 'https://claude.ai/cb?code=c&state=s' }, meta: {} });
    vi.stubGlobal('fetch', fetchMock);
    expect(await approveOAuthRequest('jwt', ID, { scopes: ['vaults:read'], vaultIds: ['v1'] })).toBe('https://claude.ai/cb?code=c&state=s');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/approve$/);
    expect(JSON.parse(init.body)).toEqual({ scopes: ['vaults:read'], vault_ids: ['v1'] });
  });

  it('denies and answers where to send the browser', async () => {
    vi.stubGlobal('fetch', reply(200, { data: { redirect_url: 'https://claude.ai/cb?error=access_denied' }, meta: {} }));
    expect(await denyOAuthRequest('jwt', ID)).toBe('https://claude.ai/cb?error=access_denied');
  });

  it('surfaces the API error code and message', async () => {
    vi.stubGlobal('fetch', reply(410, { error: { code: 'request_expired', message: 'This sign-in request has expired' } }));
    const error = await getOAuthRequest('jwt', ID).catch((e) => e);
    expect(error).toBeInstanceOf(OAuthConsentError);
    expect([error.status, error.code, error.message]).toEqual([410, 'request_expired', 'This sign-in request has expired']);
  });

  it('refuses a redirect that is not a web address (never follows javascript:)', async () => {
    vi.stubGlobal('fetch', reply(200, { data: { redirect_url: 'javascript:alert(1)' }, meta: {} }));
    await expect(denyOAuthRequest('jwt', ID)).rejects.toThrow(/return address/);
  });
});
