import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MoreHelp } from './MoreHelp';

const at = (path: string, exclude?: 'guides' | 'support') =>
  render(<MemoryRouter initialEntries={[path]}><MoreHelp exclude={exclude} /></MemoryRouter>);

describe('MoreHelp', () => {
  it("points to the help center's tabs, opening them on this page (?help=)", () => {
    at('/support', 'support');
    for (const [name, tab] of [['faq', 'faq'], ['guide', 'guide'], ['shortcuts', 'keyboard'], ['ai workflows', 'ai-workflows']]) {
      expect(screen.getByRole('link', { name: new RegExp(`^${name},`) })).toHaveAttribute('href', `/support?help=${tab}`);
    }
  });

  it('and to the guides, the walkthrough and support, leaving out the page it is on', () => {
    at('/guides', 'guides');
    expect(screen.queryByRole('link', { name: /^step-by-step guides,/ })).toBeNull();
    expect(screen.getByRole('link', { name: /^walkthrough,/ })).toHaveAttribute('href', '/walkthrough');
    expect(screen.getByRole('link', { name: /^support,/ })).toHaveAttribute('href', '/support');
  });

  it('on /support, links the guides but not itself', () => {
    at('/support', 'support');
    expect(screen.getByRole('link', { name: /^step-by-step guides,/ })).toHaveAttribute('href', '/guides');
    expect(screen.queryByRole('link', { name: /^support,/ })).toBeNull();
  });
});
