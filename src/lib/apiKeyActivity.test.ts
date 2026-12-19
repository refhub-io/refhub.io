import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/apiKeys', () => ({ getBackendApiBaseUrl: () => 'https://refhub.test/api/v1' }));

import { fetchApiKeyActivity } from '@/lib/apiKeyActivity';

const KEY = '3f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b';

describe('fetchApiKeyActivity (#271)', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn()));
  afterEach(() => vi.unstubAllGlobals());

  it("asks the API's log for the key's latest requests, with the session", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({
      data: [
        { id: 'a', method: 'GET', path: '/api/v1/vaults/v1/items', response_status: 200, duration_ms: 41, created_at: '2026-12-19T10:00:00Z' },
        { id: 'b', method: 'POST', path: '/api/v1', response_status: 404, duration_ms: null, created_at: '2026-12-19T09:00:00Z' },
      ],
      meta: { total: 57 },
    }), { status: 200 }));

    const page = await fetchApiKeyActivity('session-token', KEY);

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe(`https://refhub.test/api/v1/audit?key_id=${KEY}&per_page=20`);
    expect(init?.headers).toEqual({ Authorization: 'Bearer session-token' });
    expect(page).toEqual({
      total: 57,
      entries: [
        { id: 'a', method: 'GET', path: '/vaults/v1/items', status: 200, durationMs: 41, createdAt: '2026-12-19T10:00:00Z' },
        { id: 'b', method: 'POST', path: '/', status: 404, durationMs: null, createdAt: '2026-12-19T09:00:00Z' },
      ],
    });
  });

  it("passes the API's error message on", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ error: { code: 'invalid_query', message: 'key_id must be an API key id (a UUID)' } }), { status: 400 }));
    await expect(fetchApiKeyActivity('t', 'nope')).rejects.toThrow('key_id must be an API key id (a UUID)');
  });
});
