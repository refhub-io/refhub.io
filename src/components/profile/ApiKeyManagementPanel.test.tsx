import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

  it('names the expiration selector and announces the vault restriction', async () => {
    const user = userEvent.setup();
    render(<ApiKeyManagementPanel userId="u1" userEmail="u@example.com" accessToken="session-token" />);
    expect(await screen.findByRole('combobox', { name: 'expiration' })).toBeVisible();
    const access = screen.getByRole('button', { name: /all_accessible_vaults/, pressed: false });
    await user.click(access);
    expect(screen.getByRole('button', { name: /selected_vaults_only/, pressed: true })).toBe(access);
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
