import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FilterRuleEditor } from './FilterBuilder';
import type { Tag } from '@/types/database';
import type { PublicationFilter } from '@/types/filters';

const existingFilter: PublicationFilter[] = [
  { id: 'f1', field: 'title', operator: 'contains', value: '' },
];

describe('FilterRuleEditor — filterableFields', () => {
  it('offers every field by default', () => {
    render(<FilterRuleEditor filters={existingFilter} onFiltersChange={() => {}} tags={[]} vaults={[]} />);

    fireEvent.click(screen.getAllByRole('combobox')[0]);

    expect(screen.getByRole('option', { name: 'notes' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'vault' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'reading state' })).toBeInTheDocument();
  });

  it('restricts the field picker to the given subset', () => {
    render(
      <FilterRuleEditor
        filters={existingFilter}
        onFiltersChange={() => {}}
        tags={[]}
        vaults={[]}
        filterableFields={['title', 'authors', 'year', 'journal', 'tags', 'publication_type', 'doi']}
      />,
    );

    fireEvent.click(screen.getAllByRole('combobox')[0]);

    expect(screen.getByRole('option', { name: 'title' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'authors' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'notes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'vault' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'reading state' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'important' })).not.toBeInTheDocument();
  });

  it('defaults a newly added filter to the first allowed field', () => {
    let filters: PublicationFilter[] = [];
    const onFiltersChange = (next: PublicationFilter[]) => {
      filters = next;
    };

    const { rerender } = render(
      <FilterRuleEditor
        filters={filters}
        onFiltersChange={onFiltersChange}
        tags={[]}
        vaults={[]}
        filterableFields={['year', 'journal']}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /add filter/i }));
    rerender(
      <FilterRuleEditor
        filters={filters}
        onFiltersChange={onFiltersChange}
        tags={[]}
        vaults={[]}
        filterableFields={['year', 'journal']}
      />,
    );

    expect(filters).toHaveLength(1);
    expect(filters[0].field).toBe('year');
  });
});

describe('FilterRuleEditor — tag filter', () => {
  const tag = (id: string, name: string, parent_id: string | null = null) => ({ id, name, parent_id, color: null, depth: 0 }) as Tag;
  const tags = [tag('t1', 'topics'), tag('t2', 'attention', 't1'), tag('t3', 'must-read')];
  const filter: PublicationFilter = { id: 'f1', field: 'tags', operator: 'contains', value: '' };

  it('picks one tag, found by searching', async () => {
    const user = userEvent.setup();
    const onFiltersChange = vi.fn();
    render(<FilterRuleEditor filters={[filter]} onFiltersChange={onFiltersChange} tags={tags} vaults={[]} />);
    await user.click(screen.getByRole('button', { name: 'filter value' }));
    await user.type(screen.getByRole('textbox', { name: 'search tags' }), 'att');
    await user.click(screen.getByRole('button', { name: '#attention' }));
    expect(onFiltersChange).toHaveBeenCalledWith([{ ...filter, value: 't2' }]);
    expect(screen.queryByRole('textbox', { name: 'search tags' })).not.toBeInTheDocument();
  });

  it('shows the tag a saved filter holds', () => {
    render(<FilterRuleEditor filters={[{ ...filter, value: 't3' }]} onFiltersChange={() => {}} tags={tags} vaults={[]} />);
    expect(screen.getByRole('button', { name: 'filter value' })).toHaveTextContent('must-read');
  });
});
