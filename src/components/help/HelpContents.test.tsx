import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { HelpContents } from './HelpContents';
import { markdownSections } from '@/lib/helpSections';

const sections = markdownSections('## vaults\n\ntext\n\n### a vault?\n\nx\n\n## sharing and access\n\ny');

describe('HelpContents', () => {
  it('desktop: a column of the sections, the current one marked, jumping on click', () => {
    const onJump = vi.fn();
    render(<HelpContents sections={sections} activeId="sharing-and-access" onJump={onJump} variant="column" />);
    const nav = screen.getByRole('navigation', { name: 'contents' });
    expect(nav).toHaveTextContent('vaults');
    expect(screen.getByRole('link', { name: 'sharing and access' })).toHaveAttribute('aria-current', 'location');
    fireEvent.click(screen.getByRole('link', { name: 'a vault?' }));
    expect(onJump).toHaveBeenCalledWith('a-vault');
  });

  it('phone: a "jump to" menu of the sections', () => {
    const onJump = vi.fn();
    render(<HelpContents sections={sections} activeId="vaults" onJump={onJump} variant="menu" />);
    const menu = screen.getByRole('combobox', { name: 'jump to' });
    fireEvent.change(menu, { target: { value: 'sharing-and-access' } });
    expect(onJump).toHaveBeenCalledWith('sharing-and-access');
  });

  it('nothing for content without sections', () => {
    const { container } = render(<HelpContents sections={[]} onJump={vi.fn()} variant="menu" />);
    expect(container).toBeEmptyDOMElement();
  });
});
