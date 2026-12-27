// The privacy policy covers what reaches refhub through API keys and connected chat apps (claude.ai,
// ChatGPT; refhub-io/.netlify#102): connector directories check this.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/layout/ThemeToggle', () => ({ ThemeToggle: () => null }));
import PrivacyPolicy from './PrivacyPolicy';

describe('PrivacyPolicy', () => {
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
});
