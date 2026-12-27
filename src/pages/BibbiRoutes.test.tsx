import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const auth = vi.hoisted(() => ({ value: { user: null as null | { id: string }, session: null as null | { access_token: string }, loading: false } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth.value }));
const bibbiApi = vi.hoisted(() => ({ listConversations: vi.fn(), getConversation: vi.fn(), fetchBibbiSettings: vi.fn() }));
vi.mock('@/lib/bibbi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/bibbi')>()), ...bibbiApi }));

vi.mock('@/hooks/useVaults', () => ({ useVaults: () => ({ ownedVaults: [], sharedVaults: [] }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
// Inside the app shell (#511): the page asks it for the mobile menu.
vi.mock('@/components/layout/appShellContext', () => ({ useAppShell: () => ({ isMobileMenuOpen: false, openMobileMenu: () => {}, openCreateVault: () => {}, openEditVault: () => {}, onVaultsChanged: () => () => {}, setDropHandler: () => {} }), useShellDropHandler: () => {} }));

import AuthWrapper from '@/components/layout/AuthWrapper';
import BibbiRedirect from './BibbiRedirect';
import BibbiChat from './BibbiChat';

const at = (path: string, chat: React.ReactNode = <AuthWrapper><BibbiChat /></AuthWrapper>) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/bibbi" element={<BibbiRedirect />} />
      <Route path="/bibbi/chat" element={chat} />
      <Route path="/bibbi/chat/:conversationId" element={chat} />
      <Route path="/meet-bibbi" element={<p>meet page</p>} />
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => { for (const fn of Object.values(bibbiApi)) fn.mockReset(); });

describe('bibbi routes', () => {
  it('forwards a signed-out /bibbi to the public page', async () => {
    auth.value = { user: null, session: null, loading: false };
    at('/bibbi');
    expect(await screen.findByText('meet page')).toBeTruthy();
  });

  it('forwards a signed-in /bibbi to the chat', async () => {
    auth.value = { user: { id: 'u1' }, session: { access_token: 't' }, loading: false };
    at('/bibbi', <p>chat page</p>);
    expect(await screen.findByText('chat page')).toBeTruthy();
  });

  it('asks a signed-out visitor to sign in on /bibbi/chat, and calls no bibbi API', async () => {
    auth.value = { user: null, session: null, loading: false };
    at('/bibbi/chat');
    expect(await screen.findByText('// authentication_required')).toBeTruthy();
    expect(bibbiApi.listConversations).not.toHaveBeenCalled();
    expect(bibbiApi.fetchBibbiSettings).not.toHaveBeenCalled();
  });

  it("loads the chat and the list while it still checks the user's key, not after", async () => {
    auth.value = { user: { id: 'u1' }, session: { access_token: 't' }, loading: false };
    bibbiApi.fetchBibbiSettings.mockReturnValue(new Promise(() => {}));
    bibbiApi.listConversations.mockResolvedValue([]);
    bibbiApi.getConversation.mockResolvedValue({ conversation: { id: 'c1', title: 'x', vault_id: null, created_at: '', last_message_at: '', expires_at: '' }, messages: [], proposals: [] });
    at('/bibbi/chat/c1');
    await waitFor(() => expect(bibbiApi.getConversation).toHaveBeenCalledWith('t', 'c1'));
    expect(bibbiApi.listConversations).toHaveBeenCalledTimes(1);
  });
});
