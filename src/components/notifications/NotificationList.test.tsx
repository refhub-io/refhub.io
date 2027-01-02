import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { Notification } from '@/hooks/useNotifications';

const actions = vi.hoisted(() => ({ markAsRead: vi.fn(async () => {}), deleteNotification: vi.fn(async () => {}) }));
vi.mock('@/hooks/useNotifications', () => ({ useNotifications: () => actions }));

import { NotificationList } from './NotificationList';

const note = (id: string, type: string, message: string, read = false) => ({
  id, type, message, read, user_id: 'u1', title: `title ${id}`, data: { vault_id: 'v1' }, created_at: new Date().toISOString(),
}) as Notification;
const added = note('n1', 'vault_publication_added', 'Lin added 3 papers to "V"');

function renderList(notifications: Notification[], onNavigate?: () => void, art = false) {
  render(
    <MemoryRouter initialEntries={['/activity']}>
      <Routes>
        <Route path="/activity" element={<NotificationList notifications={notifications} onNavigate={onNavigate} art={art} />} />
        <Route path="/vault/v1" element={<p>the vault</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.clearAllMocks());

describe('NotificationList', () => {
  it('opens a notification where it leads, and marks it read', () => {
    const onNavigate = vi.fn();
    renderList([added], onNavigate);
    fireEvent.click(screen.getByText('Lin added 3 papers to "V"'));
    expect(screen.getByText('the vault')).toBeInTheDocument();
    expect(actions.markAsRead).toHaveBeenCalledWith('n1');
    expect(onNavigate).toHaveBeenCalled();
  });

  it('only marks read one that leads nowhere', () => {
    const onNavigate = vi.fn();
    renderList([note('n2', 'vault_favorited', 'Tom favorited "V"')], onNavigate);
    fireEvent.click(screen.getByText('Tom favorited "V"'));
    expect(actions.markAsRead).toHaveBeenCalledWith('n2');
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('marks read and deletes without opening', () => {
    renderList([added]);
    fireEvent.click(screen.getByRole('button', { name: 'mark read' }));
    fireEvent.click(screen.getByRole('button', { name: 'delete notification' }));
    expect(actions.markAsRead).toHaveBeenCalledWith('n1');
    expect(actions.deleteNotification).toHaveBeenCalledWith('n1');
    expect(screen.queryByText('the vault')).not.toBeInTheDocument();
  });

  it('offers no mark read on a read one', () => {
    renderList([{ ...added, read: true }]);
    expect(screen.queryByRole('button', { name: 'mark read' })).not.toBeInTheDocument();
  });

  it('on the activity page, an empty list shows bibbi asleep; the dropdown stays plain', () => {
    renderList([], undefined, true);
    expect((document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction') ?? null)).toBe('sleepy');
  });

  it('says so when there are none', () => {
    renderList([]);
    expect(screen.getByText('// no notifications yet')).toBeInTheDocument();
  });
});
