import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { KeyboardProvider } from '@/contexts/KeyboardContext';
import { PublicationList } from './PublicationList';

vi.mock('@/components/notifications/NotificationDropdown', () => ({ NotificationDropdown: () => null }));
const MOOD = () => (document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction') ?? null);

function renderLoading(over: Record<string, unknown> = {}) {
  render(
    <MemoryRouter>
      <KeyboardProvider>
        <PublicationList
          publications={[]}
          isLoadingPublications
          paged={{ total: 0, hasMore: false, loadingMore: false, loadMore: vi.fn(), loadAll: vi.fn(async () => {}), onQueryChange: vi.fn() }}
          tags={[]}
          vaults={[]}
          publicationTagsMap={{}}
          relationsCountMap={{}}
          selectedVault={{ id: 'v1', name: 'A vault' } as never}
          onExportBibtex={() => {}}
          {...over}
        />
      </KeyboardProvider>
    </MemoryRouter>,
  );
}

describe('PublicationList while its papers load', () => {
  beforeEach(() => localStorage.clear());

  it('shows skeleton cards in the shape of the cards to come, not a spinner', () => {
    renderLoading();
    expect(screen.getByRole('status')).toHaveTextContent('// loading_papers');
    expect(document.querySelectorAll('[data-skeleton-card]').length).toBeGreaterThan(0);
  });

  it('an empty vault shows bibbi with the empty box; a search that finds nothing, bibbi searching', () => {
    renderLoading({ isLoadingPublications: false });
    expect(screen.getByText('// no_papers_yet')).toBeInTheDocument();
    expect(MOOD()).toBe('empty-vault');
    fireEvent.change(screen.getAllByPlaceholderText(/search_papers/)[0], { target: { value: 'nothing like this' } });
    expect(screen.getByText('// no_results_found')).toBeInTheDocument();
    expect(MOOD()).toBe('searching');
  });

  it('in table view, skeleton table rows', () => {
    renderLoading();
    fireEvent.click(screen.getByTitle('table view'));
    expect(document.querySelectorAll('[data-skeleton-row]').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('[data-skeleton-card]').length).toBe(0);
  });
});
