import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { PublicationFilter } from '@/types/filters';

// The counts come from the server (library_filter_counts); here, from this stand-in.
let counts: number[] | null = null;
// The hook's shape: each set's count, and how many any set matches.
const askedFor: (PublicationFilter[][] | null)[] = [];
vi.mock('@/hooks/useLibraryFilterCounts', () => ({
  useLibraryFilterCounts: (sets: PublicationFilter[][] | null) => { askedFor.push(sets); return counts ? { counts, any: 0 } : null; },
}));

import { SmartCollectionDialog } from './SmartCollectionDialog';
import type { SmartCollection } from '@/types/database';

describe('SmartCollectionDialog', () => {
  it('shows the match count the server gives, and "counting" until it does', () => {
    counts = null;
    const { rerender } = render(
      <SmartCollectionDialog
        open
        onOpenChange={() => {}}
        editingCollection={null}
        tags={[]}
        vaults={[]}
        onSave={vi.fn()}
      />,
    );
    expect(screen.getByText(/counting_matching_papers/i)).toBeInTheDocument();
    counts = [2];
    rerender(
      <SmartCollectionDialog
        open
        onOpenChange={() => {}}
        editingCollection={null}
        tags={[]}
        vaults={[]}
        onSave={vi.fn()}
      />,
    );
    expect(screen.getByText(/2_matching_papers/i)).toBeInTheDocument();
  });

  it("asks for the whole set of rules, then each rule's running narrowing, only while open", () => {
    counts = [3, 10, 3];
    askedFor.length = 0;
    const rules: PublicationFilter[] = [
      { id: 'r1', field: 'year', operator: 'greater_than', value: '2018' } as PublicationFilter,
      { id: 'r2', field: 'title', operator: 'contains', value: 'graph' } as PublicationFilter,
    ];
    const collection = { id: 'c1', user_id: 'u1', name: 'Recent graphs', description: null, color: null, filters: rules, created_at: '', updated_at: '' } as SmartCollection;
    const { rerender } = render(
      <SmartCollectionDialog open onOpenChange={() => {}} editingCollection={collection} tags={[]} vaults={[]} onSave={vi.fn()} />,
    );
    expect(askedFor.at(-1)).toEqual([rules, [rules[0]], rules]);
    expect(screen.getByText(/narrows to 10_papers/)).toBeInTheDocument();
    expect(screen.getByText(/3_matching_papers_total/)).toBeInTheDocument();
    rerender(<SmartCollectionDialog open={false} onOpenChange={() => {}} editingCollection={collection} tags={[]} vaults={[]} onSave={vi.fn()} />);
    expect(askedFor.at(-1)).toBeNull();
  });

  it('requires a name before the submit button is enabled', () => {
    render(
      <SmartCollectionDialog
        open
        onOpenChange={() => {}}
        editingCollection={null}
        tags={[]}
        vaults={[]}
        onSave={vi.fn()}
      />,
    );
    // A new (not-yet-editing) collection's submit button reads "create_collection",
    // matching VaultDialog's create_vault/save_changes distinction.
    expect(screen.getByRole('button', { name: /create_collection/i })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'Reading list' } });
    expect(screen.getByRole('button', { name: /create_collection/i })).not.toBeDisabled();
  });

  it('prefills and saves the description alongside the name', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const editingCollection: SmartCollection = {
      id: 'c1', user_id: 'u1', name: 'Unread guidance', description: 'papers to read before the survey',
      color: '#a855f7', filters: [], created_at: 't', updated_at: 't',
    };
    render(
      <SmartCollectionDialog
        open
        onOpenChange={() => {}}
        editingCollection={editingCollection}
        tags={[]}
        vaults={[]}
        onSave={onSave}
      />,
    );
    const descriptionField = screen.getByLabelText(/description/i);
    expect(descriptionField).toHaveValue('papers to read before the survey');

    fireEvent.change(descriptionField, { target: { value: 'updated intent' } });
    fireEvent.click(screen.getByRole('button', { name: /save_changes/i }));

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Unread guidance', description: 'updated intent' }),
    );
  });
});
