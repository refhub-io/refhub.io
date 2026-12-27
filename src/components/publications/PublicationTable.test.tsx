import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Publication, Tag } from '@/types/database';
import { TooltipProvider } from '@/components/ui/tooltip';
import { COLUMN_WIDTHS } from '@/lib/tableColumns';
import { COLUMN_WIDTHS_STORAGE_KEY } from '@/hooks/useColumnWidths';
import { DEFAULT_VISIBLE_COLUMNS } from './ViewSettings';
import { PublicationTable } from './PublicationTable';

// jsdom has no layout: give the scroll area a height so the virtualizer mounts rows, and a
// PointerEvent that carries clientX for the drag.
beforeAll(() => {
  // The virtualizer sizes its window from the scroll area's clientHeight.
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('overflow-auto') ? 800 : 0;
  });
  if (typeof window.PointerEvent === 'undefined') {
    class TestPointerEvent extends MouseEvent {
      pointerId: number;
      constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerId = init.pointerId ?? 1; }
    }
    window.PointerEvent = TestPointerEvent as unknown as typeof PointerEvent;
  }
});

const tags: Tag[] = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].map((name, i) => ({ id: `t${i}`, name, color: '#888888', parent_id: null, user_id: 'u1', vault_id: 'v1', created_at: '', updated_at: '' }) as unknown as Tag);
const paper = { id: 'p1', title: 'a paper', authors: ['Ann Abel'], year: 2021, journal: 'TVCG' } as unknown as Publication;

function renderTable(onSort = vi.fn()) {
  render(
    <TooltipProvider>
      <PublicationTable
        publications={[paper]}
        tags={tags}
        vaults={[]}
        publicationTagsMap={{ p1: tags.map((t) => t.id) }}
        relationsCountMap={{}}
        selectedIds={new Set()}
        visibleColumns={{ ...DEFAULT_VISIBLE_COLUMNS, tags: true }}
        onToggleSelect={vi.fn()}
        onExportBibtex={vi.fn()}
        sortBy="created"
        sortDirection="desc"
        onSort={onSort}
      />
    </TooltipProvider>,
  );
  return onSort;
}
const colWidth = (key: string) => (document.querySelector(`col[data-column="${key}"]`) as HTMLTableColElement | null)?.style.width;

describe('PublicationTable column widths', () => {
  beforeEach(() => localStorage.clear());

  it('fixes each column at its width, so rows scrolling in and out never resize it', () => {
    renderTable();
    expect(screen.getByRole('table').style.tableLayout).toBe('fixed');
    expect(colWidth('tags')).toBe(`${COLUMN_WIDTHS.tags.initial}px`);
    expect(colWidth('authors')).toBe(`${COLUMN_WIDTHS.authors.initial}px`);
  });

  it('uses the widths stored in this browser', () => {
    localStorage.setItem(COLUMN_WIDTHS_STORAGE_KEY, JSON.stringify({ tags: 300 }));
    renderTable();
    expect(colWidth('tags')).toBe('300px');
  });

  it('resizes a column from the keyboard and remembers it', async () => {
    const user = userEvent.setup();
    renderTable();
    const handle = screen.getByRole('separator', { name: 'resize tags column' });
    handle.focus();
    await user.keyboard('{ArrowRight}');
    expect(colWidth('tags')).toBe(`${COLUMN_WIDTHS.tags.initial + 16}px`);
    expect(JSON.parse(localStorage.getItem(COLUMN_WIDTHS_STORAGE_KEY)!)).toEqual({ tags: COLUMN_WIDTHS.tags.initial + 16 });
  });

  it('resizes a column by dragging the edge of its header', () => {
    renderTable();
    const handle = screen.getByRole('separator', { name: 'resize tags column' });
    fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 160, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 160, pointerId: 1 });
    expect(colWidth('tags')).toBe(`${COLUMN_WIDTHS.tags.initial + 60}px`);
  });

  it('puts a column back to its default on double-click', async () => {
    localStorage.setItem(COLUMN_WIDTHS_STORAGE_KEY, JSON.stringify({ tags: 300 }));
    const user = userEvent.setup();
    renderTable();
    await user.dblClick(screen.getByRole('separator', { name: 'resize tags column' }));
    expect(colWidth('tags')).toBe(`${COLUMN_WIDTHS.tags.initial}px`);
  });

  it('does not sort when the resize edge of a sortable header is used', async () => {
    const user = userEvent.setup();
    const onSort = renderTable();
    await user.click(screen.getByRole('separator', { name: 'resize title column' }));
    expect(onSort).not.toHaveBeenCalled();
  });

  it('still shows three tags and a count of the rest', () => {
    renderTable();
    const row = screen.getByText('a paper').closest('tr')!;
    expect(within(row).getByText('+2')).toBeInTheDocument();
  });
});
