import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { HomeTab } from './HomeTab';
import { HELP_POPULAR } from '@/config/helpPopular';

const setup = () => {
  const props = { onOpen: vi.fn(), onNavigate: vi.fn(), onWhatsNew: vi.fn(), search: <input aria-label="search help" /> };
  const view = render(<HomeTab {...props} />);
  return { ...props, ...view };
};

describe('HomeTab', () => {
  it('greets with bibbi waving on the tile, above the heading, not in front of its //', () => {
    const { container } = setup();
    const tile = container.querySelector('[data-bibbi-reaction]')!;
    expect(tile.getAttribute('data-bibbi-reaction')).toBe('waving');
    const heading = screen.getByRole('heading', { name: /how_can_we_help\(\)/ });
    // stacked: a column at every width, with bibbi first
    const column = tile.closest('[data-greeting]')!.parentElement!;
    expect(column.className).toContain('flex-col');
    expect(column.className).not.toMatch(/flex-row/);
    expect(tile.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByLabelText('search help')).toBeInTheDocument();
  });

  it('while a search shows its results, the greeting bibbi steps aside (the results may bring their own)', () => {
    const props = { onOpen: vi.fn(), onNavigate: vi.fn(), onWhatsNew: vi.fn(), search: <input aria-label="search help" /> };
    const { container, rerender } = render(<HomeTab {...props} />);
    const fold = container.querySelector('[data-bibbi-reaction]')!.closest('[data-greeting]')!;
    expect(fold.getAttribute('aria-hidden')).toBeNull();
    rerender(<HomeTab {...props} searching />);
    // folds away (height and opacity glide) rather than vanishing, and is hidden from screen readers
    expect(fold.isConnected).toBe(true);
    expect(fold.getAttribute('aria-hidden')).toBe('true');
    expect(fold.className).toContain('grid-rows-[0fr]');
    expect(fold.className).toMatch(/motion-safe:transition/);
    rerender(<HomeTab {...props} />);
    expect(fold.className).toContain('grid-rows-[1fr]');
    expect(screen.getByRole('heading', { name: /how_can_we_help\(\)/ })).toBeInTheDocument();
  });

  it('six cards: five open a tab, support goes to /support', () => {
    const { onOpen, onNavigate } = setup();
    for (const [name, tab] of [['guides', 'guides'], ['faq', 'faq'], ['guide', 'guide'], ['shortcuts', 'keyboard'], ['ai agents', 'ai-workflows']] as const) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name},`) }));
      expect(onOpen).toHaveBeenLastCalledWith(tab, undefined);
    }
    fireEvent.click(screen.getByRole('button', { name: /^support,/ }));
    expect(onNavigate).toHaveBeenLastCalledWith('/support');
  });

  it('lists the popular answers from the config, each going where it points', () => {
    const { onOpen, onNavigate } = setup();
    expect(HELP_POPULAR.length).toBeGreaterThanOrEqual(4);
    for (const item of HELP_POPULAR) {
      fireEvent.click(screen.getByRole('button', { name: item.label }));
      if (item.href) expect(onNavigate).toHaveBeenLastCalledWith(item.href);
      else expect(onOpen).toHaveBeenLastCalledWith(item.tab, item.sectionId);
    }
  });

  it("shows this page's version, with what's new and the changelog", () => {
    const { onWhatsNew } = setup();
    expect(screen.getByText(`v${__APP_VERSION__}`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /what's new/ }));
    expect(onWhatsNew).toHaveBeenCalled();
    expect(screen.getByRole('link', { name: /changelog/ })).toHaveAttribute('href', expect.stringContaining('CHANGELOG.md'));
  });
});
