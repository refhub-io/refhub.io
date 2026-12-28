import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HelpContents } from './HelpContents';
import { currentSection } from './currentSection';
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

  it('desktop: each section heads a group, its subsections listed inside it', () => {
    render(<HelpContents sections={sections} onJump={vi.fn()} variant="column" />);
    const group = screen.getByRole('link', { name: 'vaults' }).closest('li')!;
    expect(within(group).getByRole('link', { name: 'a vault?' })).toBeInTheDocument();
    expect(within(group).queryByRole('link', { name: 'sharing and access' })).toBeNull();
  });

  it('phone: a styled "jump to" menu of the sections', async () => {
    const onJump = vi.fn();
    render(<HelpContents sections={sections} activeId="vaults" onJump={onJump} variant="menu" />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'jump to' }));
    await user.click(await screen.findByRole('option', { name: 'sharing and access' }));
    expect(onJump).toHaveBeenCalledWith('sharing-and-access');
  });

  it('nothing for content without sections', () => {
    const { container } = render(<HelpContents sections={[]} onJump={vi.fn()} variant="menu" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('currentSection', () => {
  // headings at 0, 400, 900 and 1500 px down the text; the window is 600 px tall
  const tops = [{ id: 'a', top: 0 }, { id: 'b', top: 400 }, { id: 'c', top: 900 }, { id: 'd', top: 1500 }];
  const at = (scrollTop: number) => currentSection(tops, { scrollTop, clientHeight: 600, scrollHeight: 1800 });

  it('the last heading above the top quarter of the window', () => {
    expect(at(0)).toBe('a');
    expect(at(300)).toBe('b');
    expect(at(800)).toBe('c');
  });

  it('the last section once the text is scrolled to the end, though its heading never reaches the top', () => {
    expect(at(1200)).toBe('d');
  });

  it('nothing without headings', () => {
    expect(currentSection([], { scrollTop: 0, clientHeight: 600, scrollHeight: 600 })).toBeUndefined();
  });
});
