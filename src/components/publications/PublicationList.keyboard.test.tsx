// After Ctrl+K and Escape (leaving the search box), the arrow keys move through the list again, in
// either view. In table view Escape handed the keys to the card list's context, so the arrows stopped
// (j/k, registered app-wide, kept working).
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { KeyboardProvider, useKeyboardContext } from '@/contexts/KeyboardContext';
import { PublicationList } from './PublicationList';
import type { Publication } from '@/types/database';

vi.mock('@/components/notifications/NotificationDropdown', () => ({ NotificationDropdown: () => null }));
beforeAll(() => {
  if (!('ResizeObserver' in globalThis)) globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

const paper = (id: string, title: string) => ({ id, title, authors: [], year: 2020, created_at: '2026-01-01', reading_state: 'unread', important: false }) as unknown as Publication;
const pubs = [paper('a', 'Alpha'), paper('b', 'Beta'), paper('c', 'Gamma')];

let active = '';
function Probe() { active = useKeyboardContext().activeContext; return null; }

function renderList(extra: Record<string, unknown> = {}) {
  render(
    <MemoryRouter>
      <KeyboardProvider>
        <Probe />
        <PublicationList
          publications={pubs}
          paged={{ total: 3, hasMore: false, loadingMore: false, loadMore: vi.fn(), loadAll: vi.fn(async () => {}), onQueryChange: vi.fn() }}
          tags={[]} vaults={[]} publicationTagsMap={{}} relationsCountMap={{}}
          selectedVault={{ id: 'v1', name: 'A vault' } as never}
          onExportBibtex={() => {}}
          {...extra}
        />
      </KeyboardProvider>
    </MemoryRouter>,
  );
}
const press = async (key: string, init: KeyboardEventInit = {}) => {
  await act(async () => {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  });
};
const focusedIndex = () => [...document.querySelectorAll('[data-focused]')].findIndex((el) => el.getAttribute('data-focused') === 'true');

describe('PublicationList keyboard after leaving the search box', () => {
  beforeEach(() => localStorage.clear());

  for (const view of ['cards', 'table'] as const) {
    it(`${view}: after Ctrl+K and Escape the keys go back to the list (its arrows work again)`, async () => {
      renderList();
      if (view === 'table') fireEvent.click(screen.getByTitle('table view'));
      await press('k', { ctrlKey: true });
      expect(document.activeElement?.tagName).toBe('INPUT');
      await press('Escape');
      expect(document.activeElement?.tagName).not.toBe('INPUT');
      expect(active).toBe(view === 'table' ? 'publication-table' : 'publication-list');
      if (view === 'cards') {
        // the cards render here (the table is virtualised and draws no rows without layout)
        const before = focusedIndex();
        await press('ArrowDown');
        expect(focusedIndex()).toBe(before + 1);
      }
    });
  }

});

describe('PublicationList: a for vault analytics, t for manage tags (in a vault)', () => {
  beforeEach(() => localStorage.clear());

  it('a opens the vault analytics', async () => {
    const onOpenGraph = vi.fn();
    renderList({ onOpenGraph });
    await press('a');
    expect(onOpenGraph).toHaveBeenCalled();
  });

  it('t opens the tag manager when the vault lets you edit tags', async () => {
    renderList({ canEditTags: true, onUpdateTag: vi.fn(), onDeleteTag: vi.fn() });
    await press('t');
    expect(await screen.findByText('manage_tags()')).toBeInTheDocument();
  });

  it('neither does anything where there is nothing to open (all_papers)', async () => {
    renderList();
    await press('a');
    await press('t');
    expect(screen.queryByText('manage_tags()')).toBeNull();
  });

  it('the help center lists them', async () => {
    const { SHORTCUT_HELP } = await import('@/lib/keyboard');
    const all = SHORTCUT_HELP.flatMap((g) => g.shortcuts.map((s) => s.combo));
    expect(all).toContain('a');
    expect(all).toContain('t');
  });
});

describe('PublicationList: d for find_duplicates (#543)', () => {
  beforeEach(() => localStorage.clear());

  it('d opens find_duplicates where it is offered', async () => {
    const onFindDuplicates = vi.fn();
    renderList({ onFindDuplicates });
    await press('d');
    expect(onFindDuplicates).toHaveBeenCalledTimes(1);
  });

  it('does nothing where find_duplicates is not offered (a vault you can only view)', async () => {
    renderList();
    await press('d');
    expect(screen.queryByText(/find_duplicates/)).toBeNull();
  });

  it('Ctrl+D stays deselect all, and does not open find_duplicates', async () => {
    const onFindDuplicates = vi.fn();
    renderList({ onFindDuplicates });
    await press('d', { ctrlKey: true });
    await press('d', { metaKey: true });
    expect(onFindDuplicates).not.toHaveBeenCalled();
  });

  it('the help center lists it, and the button shows the key', async () => {
    const { SHORTCUT_HELP } = await import('@/lib/keyboard');
    const all = SHORTCUT_HELP.flatMap((g) => g.shortcuts.map((s) => s.combo));
    expect(all).toContain('d');
    renderList({ onFindDuplicates: vi.fn() });
    expect(screen.getByRole('button', { name: 'find_duplicates' }).textContent).toContain('d');
  });
});

describe('PublicationList: expand vault (cascading citation expansion)', () => {
  beforeEach(() => localStorage.clear());

  it('offers expand_vault in the header when the vault can be expanded, and opens it', () => {
    const onExpandVault = vi.fn();
    renderList({ onExpandVault });
    fireEvent.click(screen.getByRole('button', { name: 'expand_vault' }));
    expect(onExpandVault).toHaveBeenCalled();
  });

  it('nothing when it can\'t (not the owner)', () => {
    renderList();
    expect(screen.queryByRole('button', { name: 'expand_vault' })).toBeNull();
  });
});
