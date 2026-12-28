import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { HelpSearch } from './HelpSearch';
import { buildHelpIndex } from '@/lib/helpSearch';

const index = buildHelpIndex({
  guide: '## sharing and access\n\ninvite people to a vault.',
  faq: '## vaults\n\n### how do i share a vault?\n\nopen the vault settings.',
  aiWorkflows: '',
});

describe('HelpSearch', () => {
  it('lists matches as you type, the best first, and Enter opens it', () => {
    const onChoose = vi.fn();
    render(<HelpSearch index={index} query="share" onQueryChange={() => {}} onChoose={onChoose} />);
    const options = screen.getAllByRole('option');
    expect(options[0]).toHaveTextContent('how do i share a vault?');
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ sectionId: 'how-do-i-share-a-vault' }));
  });

  it('arrow keys move through the results', () => {
    const onChoose = vi.fn();
    render(<HelpSearch index={index} query="share" onQueryChange={() => {}} onChoose={onChoose} />);
    const box = screen.getByRole('combobox');
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ sectionId: 'sharing-and-access' }));
  });

  it('with no matches, says so and offers the faq and support', () => {
    render(<HelpSearch index={index} query="xylophone" onQueryChange={() => {}} onChoose={vi.fn()} onOpenFaq={vi.fn()} />);
    expect(screen.getByText(/no_results/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /faq/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /support/ })).toHaveAttribute('href', '/support');
  });

  it('Escape with text clears it, and stops there (the help center stays open)', () => {
    const onQueryChange = vi.fn();
    render(<HelpSearch index={index} query="share" onQueryChange={onQueryChange} onChoose={vi.fn()} />);
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    screen.getByRole('combobox').dispatchEvent(event);
    expect(onQueryChange).toHaveBeenCalledWith('');
    expect(event.defaultPrevented).toBe(true);
  });
});
