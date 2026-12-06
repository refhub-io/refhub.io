import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const auth = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: auth.user }) }));
vi.mock('@/hooks/useNotifications', () => ({
  useNotifications: () => ({ notifications: [], unreadCount: 0, markAsRead: vi.fn(), markAllAsRead: vi.fn(), deleteNotification: vi.fn() }),
}));

import { NotificationDropdown } from './NotificationDropdown';

describe('NotificationDropdown', () => {
  it('shows nothing to a visitor who is not signed in', () => {
    auth.user = null;
    const { container } = render(<MemoryRouter><NotificationDropdown /></MemoryRouter>);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the bell to a signed-in user', () => {
    auth.user = { id: 'u1' };
    render(<MemoryRouter><NotificationDropdown /></MemoryRouter>);
    expect(screen.getByRole('button')).toBeInTheDocument();
  });
});
