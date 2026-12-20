import { describe, expect, it } from 'vitest';
import { Bell } from 'lucide-react';
import type { Notification } from '@/hooks/useNotifications';
import { notificationPath, notificationStyle } from './notificationDisplay';

const note = (type: string, data: Record<string, unknown> | null = { vault_id: 'v1' }) => ({ type, data }) as Notification;

describe('notificationPath', () => {
  it.each([
    ['vault_shared', '/'],
    ['publication_updated', '/vault/v1'],
    ['vault_access_approved', '/vault/v1'],
    ['vault_access_rejected', '/vault/v1'],
    ['vault_publication_added', '/vault/v1'],
    ['vault_publication_removed', '/vault/v1'],
    ['vault_access_requested', '/dashboard?openVault=v1'],
    ['vault_favorited', null],
    ['vault_forked', null],
  ])('%s leads to %s', (type, path) => {
    expect(notificationPath(note(type))).toBe(path);
  });

  it('opens an access request at the request itself', () => {
    expect(notificationPath(note('vault_access_requested', { vault_id: 'v1', request_id: 'r1' }))).toBe('/dashboard?openVault=v1&request=r1');
  });

  it('leads nowhere without a vault', () => {
    expect(notificationPath(note('vault_shared', null))).toBeNull();
  });
});

it('gives a type this build does not know the bell', () => {
  expect(notificationStyle(note('something_new')).icon).toBe(Bell);
});
