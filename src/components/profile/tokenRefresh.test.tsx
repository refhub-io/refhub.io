// Coming back to the tab refreshes the session token. The settings panels must not reload, flashing
// their loading state, when only the token changed: they reload on sign-in or sign-out.
import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { ApiKeyManagementPanel } from './ApiKeyManagementPanel';
import { ProviderKeysPanel } from './ProviderKeysPanel';
import { LlmKeysPanel } from './LlmKeysPanel';
import { GoogleDriveSettingsPanel } from './GoogleDriveSettingsPanel';

vi.mock('@/integrations/supabase/client', () => {
  const chain: unknown = new Proxy(() => {}, {
    get: (_, prop) => (prop === 'then' ? (resolve: (v: unknown) => void) => resolve({ data: [], error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: { from: () => chain } };
});

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ data: [] }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const panels: [string, (token: string | undefined) => ReactElement][] = [
  ['api keys', (token) => <ApiKeyManagementPanel userId="u1" userEmail="u@example.com" accessToken={token} />],
  ['provider keys', (token) => <ProviderKeysPanel accessToken={token} />],
  ['language model keys', (token) => <LlmKeysPanel accessToken={token} />],
  ['google drive', (token) => <GoogleDriveSettingsPanel accessToken={token} />],
];

describe.each(panels)('%s panel', (_name, panel) => {
  it('does not reload when the session token is refreshed', async () => {
    const view = render(panel('token-1'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    const before = fetchMock.mock.calls.length;
    view.rerender(panel('token-2'));
    await new Promise((r) => setTimeout(r, 100));
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it('loads once a token arrives (signing in)', async () => {
    const view = render(panel(undefined));
    await new Promise((r) => setTimeout(r, 50));
    const before = fetchMock.mock.calls.length;
    view.rerender(panel('token-1'));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
  });
});

// Because the panels no longer reload on a new token, a switch to another account (a new token, never
// none in between) must rebuild them: the settings page keys every token-only panel by the user.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('the settings page', () => {
  const src = readFileSync(join(__dirname, '../../pages/ProfileEdit.tsx'), 'utf8');
  it.each(['ProviderKeysPanel', 'LlmKeysPanel', 'GoogleDriveSettingsPanel'])('rebuilds %s for another account (KeyedByUser)', (panel) => {
    expect(src).toMatch(new RegExp(`<KeyedByUser>\\s*<${panel}\\b`));
  });
  it('gives the api keys panel the user id it reloads on', () => {
    expect(src).toMatch(/<ApiKeyManagementPanel\s+userId=\{user\?\.id\}/);
  });
});
