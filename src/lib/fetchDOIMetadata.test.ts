import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: vi.fn() } },
}));
vi.mock('@/lib/apiKeys', () => ({
  getBackendApiBaseUrl: () => 'https://refhub.test',
}));

import { supabase } from '@/integrations/supabase/client';
import { fetchDOIMetadata } from '@/lib/bibtex';

const respond = (status: number, body: unknown) => vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(body), { status }));

// The DOI lookup goes through the API only (#268): the browser no longer calls CrossRef or OpenAlex.
describe('fetchDOIMetadata', () => {
  beforeEach(() => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { access_token: 'token', user: { id: 'user-1' } } as unknown as Session },
      error: null,
    });
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('asks the API, with the session and the DOI without its prefix, and returns its record', async () => {
    const record = { title: 'Deep learning', authors: ['Yann LeCun'], year: 2015, journal: 'Nature', volume: '521', issue: '7553', pages: '436-444', doi: '10.1038/nature14539', url: 'https://doi.org/10.1038/nature14539', type: 'article' };
    respond(200, { data: record, meta: { provider: 'crossref' } });

    await expect(fetchDOIMetadata('https://doi.org/10.1038/nature14539')).resolves.toEqual(record);

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://refhub.test/semantic-scholar/doi-metadata');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer token' });
    expect(JSON.parse(String(init?.body))).toEqual({ doi: '10.1038/nature14539' });
  });

  it('reports a DOI no provider has', async () => {
    respond(200, { data: null, meta: { provider: 'semantic_scholar' } });
    await expect(fetchDOIMetadata('10.1/none')).rejects.toThrow('DOI not found in CrossRef, OpenAlex, or Semantic Scholar');
  });

  it("passes the API's error message on", async () => {
    respond(429, { error: { code: 'rate_limit_exceeded', message: 'Too many read requests; retry in 12 s' } });
    await expect(fetchDOIMetadata('10.1/x')).rejects.toThrow('Too many read requests; retry in 12 s');
  });
});
