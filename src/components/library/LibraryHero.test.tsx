import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { LibraryHero } from './LibraryHero';

describe('LibraryHero: the_library, as the codex and researchers pages', () => {
  it('the_library in the gradient, a one-line subtitle, and all / mine / shared with their counts', () => {
    render(<LibraryHero owner="all" counts={{ mine: 629, shared: 4, all: 633 }} onOwner={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'the_library' }).querySelector('.text-gradient')).not.toBeNull();
    const options = screen.getAllByRole('radio');
    expect(options.map((o) => o.textContent)).toEqual(['all633', 'mine629', 'shared4']);
    expect(options[0]).toHaveAttribute('aria-checked', 'true');
  });

  it('picking a scope tells the page', () => {
    const onOwner = vi.fn();
    render(<LibraryHero owner="all" counts={{ mine: 629, shared: 4, all: 633 }} onOwner={onOwner} />);
    fireEvent.click(screen.getByRole('radio', { name: /mine/ }));
    expect(onOwner).toHaveBeenCalledWith('mine');
  });

  it('while the counts load, the row keeps its place but stays hidden, and fades in with them (nothing moves)', () => {
    const { rerender } = render(<LibraryHero owner="mine" counts={null} onOwner={vi.fn()} />);
    const group = screen.getByRole('radiogroup', { hidden: true });
    expect(group.className).toContain('opacity-0');
    expect(group).toHaveAttribute('aria-busy', 'true');
    rerender(<LibraryHero owner="mine" counts={{ mine: 1234, shared: 4, all: 1238 }} onOwner={vi.fn()} />);
    expect(group.className).not.toContain('opacity-0');
    expect(group.className).toContain('motion-safe:transition-opacity');
    expect(screen.getByRole('radio', { name: /mine/ }).textContent).toBe('mine1,234');
  });

  it('the phone menu button, as on the researchers page', () => {
    const open = vi.fn();
    render(<LibraryHero owner="all" counts={null} onOwner={vi.fn()} onMobileMenuOpen={open} />);
    fireEvent.click(screen.getByRole('button', { name: /menu/i }));
    expect(open).toHaveBeenCalled();
  });
});
