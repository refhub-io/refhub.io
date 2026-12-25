import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import changelog from '@/config/changelog';
import { WhatsNewProvider, useWhatsNew } from './WhatsNewContext';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, loading: false }) }));
vi.mock('@/contexts/KeyboardContext', () => ({ useKeyboardContext: () => ({ helpOverlayOpen: false }) }));
vi.mock('@/hooks/useOnboarding', () => ({ ONBOARDING_COMPLETED_EVENT: 'onboarding-completed', hasUserDismissedOnboarding: () => true }));

// Stands in for the sidebar: the loading shell draws one, then the page draws its own.
function SidebarLike() {
  const { hasUnseen } = useWhatsNew();
  return <span>{hasUnseen ? 'unseen' : 'seen'}</span>;
}

const tree = (key: string) => (
  <MemoryRouter>
    <WhatsNewProvider>
      <SidebarLike key={key} />
    </WhatsNewProvider>
  </MemoryRouter>
);

describe('WhatsNewProvider', () => {
  beforeEach(() => localStorage.setItem('refhub_whats_new_seen', String(changelog[0].id - 1)));

  it('opens the newest entry once, and keeps it open while the sidebar is drawn again (no blink)', () => {
    const { rerender } = render(tree('loading-shell'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('unseen')).toBeInTheDocument();

    rerender(tree('page'));

    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    // still unseen: a close in between would have marked it seen
    expect(localStorage.getItem('refhub_whats_new_seen')).toBe(String(changelog[0].id - 1));
  });
});
