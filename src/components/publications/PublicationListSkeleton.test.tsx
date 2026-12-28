import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PublicationListSkeleton } from './PublicationListSkeleton';

describe('PublicationListSkeleton', () => {
  it('says what is loading, once, for screen readers', () => {
    render(<PublicationListSkeleton mode="cards" message="loading_papers" />);
    expect(screen.getByRole('status')).toHaveTextContent('// loading_papers');
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
  });

  it('cards: paper cards shaped like the real ones (a selection circle, a title, authors and year)', () => {
    const { container } = render(<PublicationListSkeleton mode="cards" message="loading_papers" />);
    const cards = container.querySelectorAll('[data-skeleton-card]');
    expect(cards.length).toBeGreaterThanOrEqual(4);
    expect(cards[0].querySelector('[data-skeleton-part="select"]')).not.toBeNull();
    expect(cards[0].querySelector('[data-skeleton-part="title"]')).not.toBeNull();
    expect(cards[0].querySelector('[data-skeleton-part="meta"]')).not.toBeNull();
  });

  it("table: the table's header and rows, with the real columns", () => {
    const { container } = render(<PublicationListSkeleton mode="table" message="loading_papers" />);
    expect(container.querySelector('[data-skeleton-table-header]')).not.toBeNull();
    expect(container.querySelectorAll('[data-skeleton-row]').length).toBeGreaterThanOrEqual(6);
  });
});
