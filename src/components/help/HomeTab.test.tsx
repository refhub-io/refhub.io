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
  it('greets with bibbi, curious, at a reserved size', () => {
    const { container } = setup();
    const img = [...container.querySelectorAll('img')].find((i) => (i.getAttribute('src') ?? '').includes('/assets/bibbi/curious'))!;
    expect(img).toBeDefined();
    expect(img.getAttribute('alt')).toBe('');
    // the size is reserved on the picture's frame: 96 px on phones, 128 px from sm
    expect(container.querySelector('.size-24.sm\\:size-32')).not.toBeNull();
    expect(screen.getByRole('heading', { name: /how_can_we_help\(\)/ })).toBeInTheDocument();
    expect(screen.getByLabelText('search help')).toBeInTheDocument();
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
