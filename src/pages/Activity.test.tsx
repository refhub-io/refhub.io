import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({
  notifications: [] as unknown[], unreadCount: 0, loading: false, markAsRead: vi.fn(), markAllAsRead: vi.fn(async () => {}), deleteNotification: vi.fn(),
}));
vi.mock('@/hooks/useNotifications', () => ({ useNotifications: () => state }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, loading: false }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useVaults', () => ({ useVaults: () => ({ ownedVaults: [], sharedVaults: [] }) }));
// Inside the app shell (#511): the page asks it for the mobile menu.
vi.mock('@/components/layout/appShellContext', () => ({ useAppShell: () => ({ isMobileMenuOpen: false, openMobileMenu: () => {}, openCreateVault: () => {}, openEditVault: () => {}, onVaultsChanged: () => () => {}, setDropHandler: () => {} }), useShellDropHandler: () => {} }));

import { Activity } from './Activity';

const note = (id: string, type: string, read = false) => ({
  id, type, read, user_id: 'u1', title: id, message: `message ${id}`, data: { vault_id: 'v1' }, created_at: new Date().toISOString(),
});
// The app shell draws the page's main landmark; here the test does.
const stat = (label: RegExp) => screen.getByText(label, { selector: 'main span' }).textContent;

beforeEach(() => {
  vi.clearAllMocks();
  state.notifications = [
    note('n1', 'vault_publication_added'),
    note('n2', 'vault_publication_removed'),
    note('n3', 'vault_access_requested'),
    note('n4', 'vault_favorited'),
    note('n5', 'vault_publication_added', true),
  ];
  state.unreadCount = 4;
});

describe('Activity page', () => {
  it('sums up what is unread, and lists read ones too', () => {
    render(<MemoryRouter><main><Activity /></main></MemoryRouter>);
    expect(stat(/unread$/)).toBe('4 unread');
    expect(stat(/access request$/)).toBe('1 access request');
    expect(stat(/paper changes$/)).toBe('2 paper changes');
    expect(screen.getByText('message n5')).toBeInTheDocument();
  });

  it('marks everything read, and offers that only when something is unread', () => {
    const { rerender } = render(<MemoryRouter><main><Activity /></main></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'mark_all_read' }));
    expect(state.markAllAsRead).toHaveBeenCalled();
    state.unreadCount = 0;
    rerender(<MemoryRouter><main><Activity /></main></MemoryRouter>);
    expect(screen.queryByRole('button', { name: 'mark_all_read' })).not.toBeInTheDocument();
  });
});
