import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { KeyboardProvider } from '@/contexts/KeyboardContext';
import { PublicationList } from './PublicationList';
import type { Publication } from '@/types/database';
import type { PagedListSource } from '@/lib/vaultPaging';

vi.mock('@/components/notifications/NotificationDropdown', () => ({ NotificationDropdown: () => null }));

const paper = (id: string, title: string) => ({ id, title, authors: [], year: 2020, created_at: '2026-01-01', reading_state: 'unread', important: false }) as unknown as Publication;

function renderPaged(paged: Partial<PagedListSource>, publications = [paper('a', 'Zeta Paper'), paper('b', 'Alpha Paper')]) {
  const source: PagedListSource = {
    total: 899, hasMore: true, loadingMore: false, loadMore: vi.fn(), loadAll: vi.fn(async () => {}), onQueryChange: vi.fn(), ...paged,
  };
  render(
    <MemoryRouter>
      <KeyboardProvider>
        <PublicationList
          publications={publications}
          paged={source}
          tags={[]}
          vaults={[]}
          publicationTagsMap={{}}
          relationsCountMap={{}}
          selectedVault={{ id: 'v1', name: 'A vault' } as never}
          onExportBibtex={() => {}}
          onMobileMenuOpen={() => {}}
        />
      </KeyboardProvider>
    </MemoryRouter>,
  );
  return source;
}

describe('PublicationList, paged (#295)', () => {
  beforeEach(() => localStorage.clear());

  it('names the controls for each paper and exposes its selection', () => {
    renderPaged({});
    const checkbox = screen.getByRole('checkbox', { name: 'select Zeta Paper' });
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'select Alpha Paper' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'actions for Zeta Paper' })).toBeInTheDocument();
  });

  it('can collapse view settings without losing access to selection actions', () => {
    renderPaged({});
    const view = screen.getByRole('button', { name: 'view', expanded: false });
    fireEvent.click(view);
    expect(view).toHaveAttribute('aria-expanded', 'true');
    const options = document.getElementById(view.getAttribute('aria-controls')!);
    expect(options).toContainElement(screen.getByTitle('table view'));
    fireEvent.click(view);
    expect(view).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('checkbox', { name: 'select Alpha Paper' }));
    expect(screen.getByRole('button', { name: 'export(1)' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'clear 1 selected' }));
    expect(screen.getByRole('checkbox', { name: 'select Alpha Paper' })).not.toBeChecked();
  });

  it('gives the cards a heading level between the page title and the card titles (accessibility)', () => {
    renderPaged({});
    expect(screen.getByRole('heading', { level: 2, name: 'papers' })).toBeInTheDocument();
  });

  it("shows the server's total and keeps the server's order", () => {
    renderPaged({});
    expect(screen.getByText(/899 items/)).toBeInTheDocument();
    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(titles.indexOf('Zeta Paper')).toBeLessThan(titles.indexOf('Alpha Paper'));
  });

  it('reports a search to the server instead of filtering the loaded papers', async () => {
    const source = renderPaged({});
    fireEvent.change(screen.getByPlaceholderText('search_papers...'), { target: { value: 'graph' } });
    await waitFor(() => expect(source.onQueryChange).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'graph' })));
    expect(screen.getByText('Zeta Paper')).toBeInTheDocument();
  });

  it('select all loads every remaining page first', async () => {
    const source = renderPaged({});
    fireEvent.click(screen.getByTitle('select_all'));
    expect(source.loadAll).toHaveBeenCalled();
  });
});
