import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ChatGone } from './ChatGone';

describe('ChatGone', () => {
  it('bibbi, thinking, on the rounded tile', () => {
    render(<MemoryRouter><ChatGone /></MemoryRouter>);
    expect(document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction')).toBe('thinking');
  });

  it('says the chat is gone and leads back to the chats, with no composer', () => {
    render(<MemoryRouter><ChatGone /></MemoryRouter>);
    expect(document.body.textContent).toContain('// this chat is gone');
    expect(document.body.textContent).toContain('7 days');
    expect(screen.getByRole('link', { name: /back to chats/ }).getAttribute('href')).toBe('/bibbi/chat');
    expect(screen.queryByLabelText('message bibbi')).toBeNull();
  });
});
