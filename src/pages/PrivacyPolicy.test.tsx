// The privacy policy covers what reaches refhub through API keys and connected chat apps (claude.ai,
// ChatGPT; refhub-io/.netlify#102): connector directories check this.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/layout/ThemeToggle', () => ({ ThemeToggle: () => null }));
import PrivacyPolicy from './PrivacyPolicy';
// the shared site header and footer open the help center
vi.mock('@/contexts/KeyboardContext', () => ({ useKeyboardContext: () => ({ openHelpOverlay: () => {} }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, loading: false }) }));

describe('PrivacyPolicy', () => {
  it('stays plain: no bibbi on the legal pages', () => {
    render(<MemoryRouter><PrivacyPolicy /></MemoryRouter>);
    expect(document.querySelector('[data-bibbi-reaction]')).toBeNull();
  });

  it('covers api keys and their request log', () => {
    render(<MemoryRouter><PrivacyPolicy /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /api keys and request logs/i })).toBeInTheDocument();
    expect(screen.getByText(/only a hash of each key/i)).toBeInTheDocument();
    expect(screen.getByText(/ip address and the browser or client/i)).toBeInTheDocument();
  });

  it('covers connected chat apps: what they get, what refhub keeps, and how to disconnect', () => {
    render(<MemoryRouter><PrivacyPolicy /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /connected chat apps/i })).toBeInTheDocument();
    expect(screen.getByText(/never receives your password/i)).toBeInTheDocument();
    expect(screen.getByText(/disconnecting it revokes/i)).toBeInTheDocument();
    expect(screen.getByText(/doesn’t receive your conversations/i)).toBeInTheDocument();
  });

  it("covers bibbi: your own model key, what goes to the provider, and how long chats and pdf text are kept", () => {
    render(<MemoryRouter><PrivacyPolicy /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /^bibbi/i })).toBeInTheDocument();
    expect(screen.getByText(/stores it encrypted/i)).toBeInTheDocument();
    expect(screen.getByText(/sent to the provider you choose/i)).toBeInTheDocument();
    expect(screen.getByText(/deleted 7 days after/i)).toBeInTheDocument();
    expect(screen.getByText(/nothing changes until you approve/i)).toBeInTheDocument();
  });
});
