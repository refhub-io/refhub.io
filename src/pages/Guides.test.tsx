import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Guides from './Guides';
import Guide from './Guide';
import { useAuth } from '@/hooks/useAuth';
// the shared site header and footer open the help center
vi.mock('@/contexts/KeyboardContext', () => ({ useKeyboardContext: () => ({ openHelpOverlay: () => {} }) }));

vi.mock('@/hooks/useAuth', () => ({ useAuth: vi.fn() }));

const renderAt = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/guides" element={<Guides />} />
      <Route path="/guides/:slug" element={<Guide />} />
    </Routes>
  </MemoryRouter>,
);

describe('guides pages', () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue({ user: null } as ReturnType<typeof useAuth>);
  });

  it('lists the guides by category, each linking to its page', () => {
    renderAt('/guides');
    expect(screen.getByRole('heading', { level: 1, name: /guides/i })).toBeInTheDocument();
    expect((document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction') ?? null)).toBe('reviewing-paper');
    const section = screen.getByRole('region', { name: 'move to refhub' });
    expect(within(section).getByRole('link', { name: /from zotero to refhub/i })).toHaveAttribute('href', '/guides/from-zotero');
    expect(screen.getByRole('link', { name: /your first vault/i })).toHaveAttribute('href', '/guides/first-vault');
  });

  it('keeps the public header and footer around them', () => {
    renderAt('/guides');
    expect(screen.getByRole('link', { name: /refhub\.io/i })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'privacy' })).toHaveAttribute('href', '/privacy');
    expect(screen.getAllByRole('link', { name: 'guides' }).some((a) => a.getAttribute('href') === '/guides')).toBe(true);
  });

  it('shows a guide: its title, numbered steps and both themes of each screenshot', () => {
    const { container } = renderAt('/guides/inbox');
    expect(screen.getByRole('heading', { level: 1, name: 'the inbox' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 3 }).length).toBe(9);
    expect(container.querySelector('img[src="/assets/guides/inbox/01-inbox-light.webp"]')).not.toBeNull();
    expect(container.querySelector('img[src="/assets/guides/inbox/01-inbox-dark.webp"]')).not.toBeNull();
    for (const back of screen.getAllByRole('link', { name: /all guides/i })) expect(back).toHaveAttribute('href', '/guides');
  });

  it('opens a screenshot larger when clicked, and closes it again', () => {
    renderAt('/guides/inbox');
    fireEvent.click(screen.getAllByRole('button', { name: /enlarge screenshot/i })[0]);
    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelector('img[src="/assets/guides/inbox/01-inbox-light.webp"]')).not.toBeNull();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows code steps and the migration guides\' lists', () => {
    const { container } = renderAt('/guides/from-mendeley');
    expect(screen.getByRole('heading', { level: 3, name: 'comes across' })).toBeInTheDocument();
    expect(screen.getByText(/mendeley tags/)).toBeInTheDocument();
    // the export step shows mendeley's menu path in place of a screenshot
    expect([...container.querySelectorAll('ol li span')].map((s) => s.textContent)).toContain('export collection…');
    renderAt('/guides/ai-agents');
    expect(document.querySelector('pre')?.textContent).toContain('/refhub');
  });

  it('chat apps: each app\'s menu path, the consent screenshots, and example requests', () => {
    const { container } = renderAt('/guides/chat-apps');
    expect(screen.getByRole('heading', { level: 1, name: /refhub in claude and chatgpt/ })).toBeInTheDocument();
    const menus = [...container.querySelectorAll('ol li span')].map((s) => s.textContent);
    expect(menus).toEqual(expect.arrayContaining(['add custom connector', 'add custom mcp server']));
    expect(container.textContent).toContain('https://refhub-api.netlify.app/mcp');
    expect(container.textContent).toContain('automatic registration (dcr)');
    expect(document.querySelector('pre')?.textContent).toContain('efficient inference');
    expect([...container.querySelectorAll('img')].some((img) => /chat-apps\/01-consent-/.test(img.getAttribute('src') ?? ''))).toBe(true);
  });

  it('says so for a guide that does not exist, and links back', () => {
    renderAt('/guides/nope');
    expect(screen.getByText(/guide_not_found/)).toBeInTheDocument();
    expect((document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction') ?? null)).toBe('searching');
    expect(screen.getByRole('link', { name: /all guides/i })).toHaveAttribute('href', '/guides');
  });
});
