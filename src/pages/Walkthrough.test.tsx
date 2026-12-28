import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Walkthrough from './Walkthrough';
import { useAuth } from '@/hooks/useAuth';
// the shared site header and footer open the help center
vi.mock('@/contexts/KeyboardContext', () => ({ useKeyboardContext: () => ({ openHelpOverlay: () => {} }) }));

vi.mock('@/hooks/useAuth', () => ({ useAuth: vi.fn() }));

const renderPage = () => render(<MemoryRouter initialEntries={['/walkthrough']}><Walkthrough /></MemoryRouter>);

describe('Walkthrough', () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue({ user: null } as ReturnType<typeof useAuth>);
  });

  it('plays the walkthrough video without signing in, with sound once you press play', () => {
    const { container } = renderPage();
    const video = container.querySelector('video') as HTMLVideoElement;
    expect(video.getAttribute('src')).toBe('/assets/promo/walkthrough/wide.mp4');
    expect(video.muted).toBe(false);
    expect(screen.getByRole('heading', { name: /walkthrough/i })).toBeInTheDocument();
  });

  it('links to the same video on youtube, in a new tab', () => {
    renderPage();
    const link = screen.getByRole('link', { name: /watch on youtube/i });
    expect(link).toHaveAttribute('href', 'https://youtu.be/FIbWd0iM79I');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('has only the header and footer around it: home, about, the codex, sign in, legal links', () => {
    renderPage();
    expect(screen.getByRole('link', { name: /refhub\.io/i })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'about' })).toHaveAttribute('href', '/about');
    expect(screen.getAllByRole('link', { name: 'the codex' })[0]).toHaveAttribute('href', '/codex');
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/auth');
    expect(screen.getByRole('link', { name: 'privacy' })).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: 'terms' })).toHaveAttribute('href', '/tos');
  });
});
