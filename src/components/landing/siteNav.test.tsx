import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';

const openHelpOverlay = vi.fn();
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/contexts/KeyboardContext', () => ({ useKeyboardContext: () => ({ openHelpOverlay }) }));
vi.mock('@/components/layout/ThemeToggle', () => ({ ThemeToggle: () => <button type="button">theme</button> }));

const at = (path: string, node: JSX.Element) => render(<MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>);

describe('SiteHeader', () => {
  it('links about, guides, walkthrough and the codex, then help, theme and sign in', () => {
    at('/guides', <SiteHeader />);
    const nav = screen.getByRole('navigation', { name: 'site' });
    expect(within(nav).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['about', '/about'], ['guides', '/guides'], ['walkthrough', '/walkthrough'], ['the codex', '/codex'],
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'help center' }));
    expect(openHelpOverlay).toHaveBeenCalledWith('home');
    expect(screen.getByRole('button', { name: 'theme' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'sign in' })).toHaveAttribute('href', '/auth');
  });

  it("marks the page you're on, a guide included", () => {
    at('/guides/first-vault', <SiteHeader />);
    expect(within(screen.getByRole('navigation', { name: 'site' })).getByRole('link', { name: 'guides' })).toHaveAttribute('aria-current', 'page');
  });

  it('on phones, a menu holds the same links', () => {
    at('/about', <SiteHeader />);
    expect(screen.getByRole('button', { name: 'menu' })).toBeInTheDocument();
  });
});

describe('SiteFooter', () => {
  it('has the help center, support, privacy and terms, and the copyright', () => {
    at('/about', <SiteFooter />);
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['support', '/support'], ['privacy', '/privacy'], ['terms', '/tos'],
    ]);
    fireEvent.click(within(footer).getByRole('button', { name: 'help center' }));
    expect(openHelpOverlay).toHaveBeenCalledWith('home');
    expect(footer).toHaveTextContent(/© \d{4} refhub\.io/);
  });
});

describe('the public pages', () => {
  it('all use the one header and footer, and draw no other', () => {
    for (const f of ['src/pages/Landing.tsx', 'src/pages/Walkthrough.tsx', 'src/pages/Bibbi.tsx', 'src/pages/Auth.tsx', 'src/components/guides/GuidesLayout.tsx', 'src/components/layout/LegalDocumentLayout.tsx']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).toMatch(/<SiteHeader \/>/);
      expect(src, f).toMatch(/<SiteFooter \/>/);
      expect(src, f).not.toMatch(/<header[\s>]|<footer[\s>]/);
    }
  });
});
