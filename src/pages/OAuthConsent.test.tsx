// The consent page for chat apps (refhub-io/.netlify#102): claude.ai or ChatGPT sends the browser here,
// the user chooses what the app may do, and the browser goes back to the app.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ value: { user: { id: 'u1', email: 'a@b.c' } as { id: string; email: string } | null, session: { access_token: 'jwt' } as { access_token: string } | null, loading: false } }));
const api = vi.hoisted(() => ({ getOAuthRequest: vi.fn(), approveOAuthRequest: vi.fn(), denyOAuthRequest: vi.fn(), sendBrowserTo: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth.value }));
vi.mock('@/lib/oauthConsent', async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }));
vi.mock('@/lib/accessibleVaults', () => ({ loadAccessibleVaults: vi.fn().mockResolvedValue([
  { id: 'v1', name: 'thesis', updatedAt: '', permission: 'owner' },
  { id: 'v2', name: 'reading group', updatedAt: '', permission: 'editor' },
]) }));
vi.mock('@/components/layout/ThemeToggle', () => ({ ThemeToggle: () => null }));

import OAuthConsent from './OAuthConsent';
import { OAuthConsentError } from '@/lib/oauthConsent';

const ID = '00000000-0000-4000-8000-000000000001';
const pending = (over = {}) => ({ id: ID, clientName: 'Claude', redirectHost: 'claude.ai', verified: true, status: 'pending', expiresAt: null, ...over });

function renderAt(search = `?request=${ID}`) {
  render(
    <MemoryRouter initialEntries={[`/oauth/consent${search}`]}>
      <Routes>
        <Route path="/oauth/consent" element={<OAuthConsent />} />
        <Route path="/auth" element={<p>auth page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  auth.value = { user: { id: 'u1', email: 'a@b.c' }, session: { access_token: 'jwt' }, loading: false };
  api.getOAuthRequest.mockResolvedValue(pending());
  api.approveOAuthRequest.mockResolvedValue('https://claude.ai/cb?code=c&state=s');
  api.denyOAuthRequest.mockResolvedValue('https://claude.ai/cb?error=access_denied');
});
afterEach(() => { vi.clearAllMocks(); localStorage.clear(); });

describe('OAuthConsent', () => {
  it('signed out: asks to sign in, and comes back here afterwards', () => {
    auth.value = { user: null, session: null, loading: false };
    renderAt();
    fireEvent.click(screen.getByRole('button', { name: /sign in to continue/i }));
    expect(localStorage.getItem('redirectAfterLogin')).toBe(`/oauth/consent?request=${ID}`);
    expect(screen.getByText('auth page')).toBeInTheDocument();
    expect(api.getOAuthRequest).not.toHaveBeenCalled();
  });

  it('shows the app, where it returns to, and that the host is verified', async () => {
    renderAt();
    expect(await screen.findByRole('heading', { name: /connect claude to refhub/i })).toBeInTheDocument();
    expect(screen.getByText('claude.ai')).toBeInTheDocument();
    expect(screen.getByText(/verified/i)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /bibbi/i })).toBeInTheDocument();
  });

  it('says which choice covers sections: they need manage vaults (vaults:admin), not read and write', async () => {
    renderAt();
    const write = (await screen.findByRole('radio', { name: /read and write/i })).closest('label')!;
    expect(write.textContent).not.toMatch(/sections/);
    expect(screen.getByText(/arrange sections/i).closest('label')?.textContent).toMatch(/manage vaults/);
  });

  it('an unknown host: the name is shown as unverified, the host as who it is', async () => {
    api.getOAuthRequest.mockResolvedValue(pending({ clientName: 'Claude', redirectHost: 'claude-ai.attacker.net', verified: false }));
    renderAt();
    expect(await screen.findByRole('heading', { name: /connect claude-ai\.attacker\.net to refhub/i })).toBeInTheDocument();
    expect(screen.getByText(/calls itself “claude”/i)).toBeInTheDocument();
    expect(screen.queryByText(/^verified$/i)).not.toBeInTheDocument();
  });

  it('approves read only on every vault by default, then sends the browser back', async () => {
    renderAt();
    fireEvent.click(await screen.findByRole('button', { name: /^approve$/i }));
    await waitFor(() => expect(api.approveOAuthRequest).toHaveBeenCalledWith('jwt', ID, { scopes: ['vaults:read'], vaultIds: [] }));
    await waitFor(() => expect(api.sendBrowserTo).toHaveBeenCalledWith('https://claude.ai/cb?code=c&state=s'));
    expect(screen.getByText('// connected')).toBeInTheDocument();
  });

  it('read and write, managing vaults, on chosen vaults', async () => {
    renderAt();
    fireEvent.click(await screen.findByRole('radio', { name: /read and write/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /manage vaults/i }));
    fireEvent.click(screen.getByRole('radio', { name: /chosen vaults/i }));
    fireEvent.click(await screen.findByRole('checkbox', { name: /thesis/i }));
    fireEvent.click(screen.getByRole('button', { name: /^approve$/i }));
    await waitFor(() => expect(api.approveOAuthRequest).toHaveBeenCalledWith('jwt', ID, { scopes: ['vaults:read', 'vaults:write', 'vaults:export', 'vaults:admin'], vaultIds: ['v1'] }));
  });

  it('chosen vaults with none ticked can’t be approved', async () => {
    renderAt();
    fireEvent.click(await screen.findByRole('radio', { name: /chosen vaults/i }));
    expect(screen.getByRole('button', { name: /^approve$/i })).toBeDisabled();
  });

  it('deny sends the browser back with the refusal', async () => {
    renderAt();
    fireEvent.click(await screen.findByRole('button', { name: /^deny$/i }));
    await waitFor(() => expect(api.sendBrowserTo).toHaveBeenCalledWith('https://claude.ai/cb?error=access_denied'));
  });

  it('an expired or answered request says to start again from the app', async () => {
    api.getOAuthRequest.mockResolvedValue(pending({ status: 'expired' }));
    renderAt();
    expect(await screen.findByText(/request_expired/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^approve$/i })).not.toBeInTheDocument();
  });

  it('an unknown request, or none in the address, says so', async () => {
    api.getOAuthRequest.mockRejectedValue(new OAuthConsentError(404, 'request_not_found', 'No such sign-in request'));
    renderAt();
    expect(await screen.findByText(/request_not_found/)).toBeInTheDocument();
  });

  it('missing request id never calls the API', async () => {
    renderAt('');
    expect(await screen.findByText(/request_not_found/)).toBeInTheDocument();
    expect(api.getOAuthRequest).not.toHaveBeenCalled();
  });

  it('inside a frame: refuses (no clickjacking)', async () => {
    const top = Object.getOwnPropertyDescriptor(window, 'top');
    Object.defineProperty(window, 'top', { configurable: true, get: () => ({}) });
    try {
      renderAt();
      expect(await screen.findByText(/open_in_its_own_tab/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^approve$/i })).not.toBeInTheDocument();
    } finally { if (top) Object.defineProperty(window, 'top', top); }
  });
});
