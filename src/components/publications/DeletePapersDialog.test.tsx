import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DeletePapersDialog } from './DeletePapersDialog';
import type { DeletionVault } from '@/lib/paperDeletion';

const v = (id: string, canDelete = true, shared = false, paperCount = 1): DeletionVault => ({ vault: { id, name: id, user_id: shared ? 'other' : 'me' }, paperCount, canDelete, shared });

describe('DeletePapersDialog', () => {
  it('bibbi, about to bin it, on the rounded tile', () => {
    const onConfirm = vi.fn();
    render(<DeletePapersDialog open onOpenChange={() => {}} papers={[{ id: 'p', title: 'Graph Layout' }]} vaults={[v('ml'), v('reading')]} onConfirm={onConfirm} />);
    expect((document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction') ?? null)).toBe('delete-confirmation');
  });

  it('deletes everywhere by default, naming the vaults', () => {
    const onConfirm = vi.fn();
    render(<DeletePapersDialog open onOpenChange={() => {}} papers={[{ id: 'p', title: 'Graph Layout' }]} vaults={[v('ml'), v('reading')]} onConfirm={onConfirm} />);
    expect(screen.getByText('// this_will_delete "Graph Layout" from the_library and from 2 vaults')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'delete_everywhere' }));
    expect([...onConfirm.mock.calls[0][0]].sort()).toEqual(['ml', 'reading']);
  });

  it('removes only from the vaults left checked, keeping the paper', () => {
    const onConfirm = vi.fn();
    render(<DeletePapersDialog open onOpenChange={() => {}} papers={[{ id: 'p', title: 'Graph Layout' }]} vaults={[v('ml'), v('reading')]} onConfirm={onConfirm} />);
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    expect(screen.getByText(/this_will_remove "Graph Layout" from 1 vault, and keep it in the_library/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'remove_from_1_vault' }));
    expect([...onConfirm.mock.calls[0][0]]).toEqual(['ml']);
  });

  it('lists view-only vaults as keeping their copy, and marks shared ones', () => {
    render(<DeletePapersDialog open onOpenChange={() => {}} papers={[{ id: 'p', title: 'T' }]} vaults={[v('ml'), v('team', true, true), v('theirs', false, true)]} onConfirm={() => {}} />);
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(screen.getByText(/shared, removes it for everyone in it/)).toBeInTheDocument();
    expect(screen.getByText('// stays_in theirs (view_only)')).toBeInTheDocument();
  });

  it('a paper in no vault: plain permanent delete', () => {
    render(<DeletePapersDialog open onOpenChange={() => {}} papers={[{ id: 'p', title: 'T' }, { id: 'q', title: 'U' }]} vaults={[]} onConfirm={() => {}} />);
    expect(screen.getByText('// this_will_permanently_delete 2 papers')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'delete_everywhere(2)' })).toBeEnabled();
  });
});
