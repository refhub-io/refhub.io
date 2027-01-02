// The support page (https://refhub.io/support): an HTTPS page with refhub's support contact, which
// connector directories ask for (ChatGPT's listing won't take an email address alone).
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/layout/ThemeToggle', () => ({ ThemeToggle: () => null }));
import Support from './Support';
// the shared site header and footer open the help center
vi.mock('@/contexts/KeyboardContext', () => ({ useKeyboardContext: () => ({ openHelpOverlay: () => {} }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, loading: false }) }));

describe('Support', () => {
  it('bibbi hugging a heart beside the heading', () => {
    render(<MemoryRouter><Support /></MemoryRouter>);
    expect((document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction') ?? null)).toBe('hugging-heart');
  });

  it('gives the support email as a link, and what to include', () => {
    render(<MemoryRouter><Support /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 1, name: /support/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'support@refhub.io' })).toHaveAttribute('href', 'mailto:support@refhub.io');
    expect(screen.getByText(/what to include/i)).toBeInTheDocument();
  });

  it('points to the guides, the issue tracker, connected apps and the privacy policy', () => {
    render(<MemoryRouter><Support /></MemoryRouter>);
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(expect.arrayContaining(['/guides', '/guides/chat-apps', 'https://github.com/refhub-io/refhub.io/issues', '/privacy']));
  });

  it('is served at /support', () => {
    expect(readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8')).toMatch(/<Route path="\/support" element=\{<Support \/>\} \/>/);
  });
});
