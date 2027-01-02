import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiKeyManagementPanel } from './ApiKeyManagementPanel';

// Any Supabase query chain (the vault list for restricted keys) answers with no rows.
vi.mock('@/integrations/supabase/client', () => {
  const chain: unknown = new Proxy(() => {}, {
    get: (_, prop) => (prop === 'then' ? (resolve: (v: unknown) => void) => resolve({ data: [], error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: { from: () => chain } };
});

const fetchMock = vi.fn();

function keyCheckbox(scope: string) {
  return screen.getAllByRole('checkbox').find((box) => box.closest('label')?.textContent?.includes(scope)) as HTMLElement;
}

describe('ApiKeyManagementPanel scopes', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return new Response(JSON.stringify({ data: { id: 'k1', label: 'my key', description: null, key_prefix: 'rhk_x', scopes: JSON.parse(String(init.body)).scopes, expires_at: null, revoked_at: null, last_used_at: null, created_at: '2026-12-03T00:00:00Z', vault_ids: [], secret: 'rhk_x_secret' } }), { status: 201 });
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('with no keys and no connected apps, one bibbi on the tab, not two', async () => {
    render(<ApiKeyManagementPanel userId="u1" userEmail="u@example.com" accessToken="session-token" />);
    expect(await screen.findByText('no_api_keys_yet')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-bibbi-reaction]').length).toBe(1);
  });

  it('names the expiration selector and announces the vault restriction', async () => {
    const user = userEvent.setup();
    render(<ApiKeyManagementPanel userId="u1" userEmail="u@example.com" accessToken="session-token" />);
    expect(await screen.findByRole('combobox', { name: 'expiration' })).toBeVisible();
    const access = screen.getByRole('button', { name: /all_accessible_vaults/, pressed: false });
    await user.click(access);
    expect(screen.getByRole('button', { name: /selected_vaults_only/, pressed: true })).toBe(access);
  });

  it('says a vault-limited key searches only its vaults, and never papers outside a vault', async () => {
    const user = userEvent.setup();
    render(<ApiKeyManagementPanel userId="u1" userEmail="u@example.com" accessToken="session-token" />);
    await user.click(await screen.findByRole('button', { name: /all_accessible_vaults/ }));
    expect(screen.getByText(/searching the library with this key covers only these vaults; papers in no vault stay hidden/)).toBeVisible();
  });

  it('keeps vaults:read checked and locked: every key can read', async () => {
    const user = userEvent.setup();
    render(<ApiKeyManagementPanel userId="u1" userEmail="u@example.com" accessToken="session-token" />);
    await waitFor(() => expect(keyCheckbox('vaults:read')).toBeDefined());

    const read = keyCheckbox('vaults:read');
    expect(read).toHaveAttribute('data-state', 'checked');
    expect(read).toBeDisabled();
    await user.click(read);
    expect(read).toHaveAttribute('data-state', 'checked');
  });

  it('sends vaults:read even after trying to untick it for a write-only key', async () => {
    const user = userEvent.setup();
    render(<ApiKeyManagementPanel userId="u1" userEmail="u@example.com" accessToken="session-token" />);
    await waitFor(() => expect(keyCheckbox('vaults:write')).toBeDefined());

    await user.click(keyCheckbox('vaults:read'));
    await user.click(keyCheckbox('vaults:write'));
    await user.type(screen.getByLabelText(/label/i), 'my key');
    await user.click(screen.getByRole('button', { name: /create|generate/i }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true));
    const [, init] = fetchMock.mock.calls.find(([, i]) => i?.method === 'POST')!;
    expect(JSON.parse(String(init.body)).scopes).toEqual(expect.arrayContaining(['vaults:read', 'vaults:write']));
  });
});

// #271: each key's recent requests, loaded only when opened.
describe('ApiKeyManagementPanel recent activity', () => {
  const key = { id: 'k1', label: 'ci key', description: null, key_prefix: 'rhk_ci', scopes: ['vaults:read'], expires_at: null, revoked_at: null, last_used_at: '2026-12-19T10:00:00Z', created_at: '2026-12-01T00:00:00Z', vault_ids: [] };
  const auditCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).includes('/audit'));

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('/audit')) {
        return new Response(JSON.stringify({
          data: [
            { id: 'r1', method: 'GET', path: '/api/v1/vaults', response_status: 200, duration_ms: 30, created_at: new Date().toISOString() },
            { id: 'r2', method: 'PATCH', path: '/api/v1/vaults/v1/items/i1', response_status: 403, duration_ms: 12, created_at: new Date().toISOString() },
          ],
          meta: { total: 2 },
        }), { status: 200 });
      }
      if (String(url).includes('/keys')) return new Response(JSON.stringify({ data: [key] }), { status: 200 });
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("loads a key's requests only when its recent activity is opened, and shows them", async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><ApiKeyManagementPanel userId="u1" userEmail="u@example.com" accessToken="session-token" /></QueryClientProvider>);
    const toggle = await screen.findByRole('button', { name: /recent_activity/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(auditCalls()).toHaveLength(0);

    await user.click(toggle);

    const activity = await screen.findByTestId('api-key-activity');
    await waitFor(() => expect(activity.textContent).toContain('/vaults/v1/items/i1'));
    expect(activity.textContent).toContain('2_of_2');
    expect(activity.textContent).toContain('403');
    expect(String(auditCalls()[0][0])).toContain('key_id=k1');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await user.click(toggle);
    expect(screen.queryByTestId('api-key-activity')).toBeNull();
  });
});

describe('ApiKeyManagementPanel connected apps', () => {
  const row = (over: Record<string, unknown>) => ({ id: 'k1', label: 'my script', description: null, key_prefix: 'rhk_a', scopes: ['vaults:read'], expires_at: null, revoked_at: null, last_used_at: null, created_at: '2026-12-03T00:00:00Z', vault_ids: [], oauth_client_id: null, ...over });
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST' && String(url).endsWith('/revoke')) return new Response(JSON.stringify({ data: row({ id: 'k2', revoked_at: '2026-12-27T00:00:00Z', oauth_client_id: 'rhc_1' }) }), { status: 200 });
      return new Response(JSON.stringify({ data: [
        row({}),
        row({ id: 'k2', label: 'Claude via claude.ai (connected app)', key_prefix: 'rhk_b', oauth_client_id: 'rhc_1' }),
        row({ id: 'k3', label: 'Claude via claude.ai (connected app)', key_prefix: 'rhk_c', oauth_client_id: 'rhc_1', revoked_at: '2026-12-20T00:00:00Z' }),
      ] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lists an app’s key under connected apps, not with the keys, and hides replaced ones', async () => {
    render(<ApiKeyManagementPanel userId="u1" userEmail="u@example.com" accessToken="session-token" />);
    expect(await screen.findByText('my script')).toBeVisible();
    expect(screen.getByText('connected_apps')).toBeVisible();
    expect(screen.getAllByText('Claude')).toHaveLength(1);
    expect(screen.queryByText('rhk_b')).not.toBeInTheDocument();
    expect(screen.queryByText('rhk_c')).not.toBeInTheDocument();
  });

  it('disconnecting revokes the app’s key', async () => {
    const user = userEvent.setup();
    render(<ApiKeyManagementPanel userId="u1" userEmail="u@example.com" accessToken="session-token" />);
    await user.click(await screen.findByRole('button', { name: /disconnect/i }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: /^disconnect$/i }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/k2/revoke') && init?.method === 'POST')).toBe(true));
  });
});
