import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FoldableVaultAbstract } from './FoldableVaultAbstract';

beforeEach(() => localStorage.clear());

describe('FoldableVaultAbstract (public vault header)', () => {
  it('folds the description and abstract away with one button, gliding, and unfolds them again', () => {
    render(<FoldableVaultAbstract description="About graphs" abstract="A long abstract about graph drawing." />);
    const fold = screen.getByRole('button', { name: 'fold the header' });
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    const region = screen.getByText('About graphs').closest('[data-fold]') as HTMLElement;
    expect(region.className).toContain('grid-rows-[1fr]');
    fireEvent.click(fold);
    expect(screen.getByRole('button', { name: 'unfold the header' })).toHaveAttribute('aria-expanded', 'false');
    expect(region.className).toContain('grid-rows-[0fr]');
    expect(region.getAttribute('aria-hidden')).toBe('true');
    expect(region.className).toMatch(/motion-safe:transition/);
  });

  it('remembers the choice in this browser', () => {
    const { unmount } = render(<FoldableVaultAbstract description="About graphs" abstract={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'fold the header' }));
    unmount();
    render(<FoldableVaultAbstract description="About graphs" abstract={null} />);
    expect(screen.getByRole('button', { name: 'unfold the header' })).toBeInTheDocument();
  });
});
