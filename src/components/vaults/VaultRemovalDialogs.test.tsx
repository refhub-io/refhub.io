import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import type { Vault } from '@/types/database';

const deleteVault = vi.fn();
const archiveVault = vi.fn();
vi.mock('@/hooks/useVaultLifecycle', () => ({ useVaultLifecycle: () => ({ deleteVault, archiveVault }) }));

import { VaultRemovalDialogs } from './VaultRemovalDialogs';

const vault = { id: 'v-1', name: 'My vault' } as Vault;

function Harness({ mode, onDeleted, onArchived }: { mode: 'delete' | 'archive'; onDeleted?: (v: Vault) => void; onArchived?: (v: Vault) => void }) {
  const [deleteTarget, setDeleteTarget] = useState<Vault | null>(mode === 'delete' ? vault : null);
  const [archiveTarget, setArchiveTarget] = useState<Vault | null>(mode === 'archive' ? vault : null);
  return (
    <>
      <output data-testid="targets">{`${deleteTarget?.id ?? '-'} ${archiveTarget?.id ?? '-'}`}</output>
      <VaultRemovalDialogs
        deleteTarget={deleteTarget} onDeleteTargetChange={setDeleteTarget}
        archiveTarget={archiveTarget} onArchiveTargetChange={setArchiveTarget}
        onDeleted={onDeleted} onArchived={onArchived}
      />
    </>
  );
}

describe('VaultRemovalDialogs (#266)', () => {
  beforeEach(() => { deleteVault.mockReset(); archiveVault.mockReset(); });

  it('bibbi, about to bin it, on the delete dialog', () => {
    deleteVault.mockResolvedValue('deleted');
    const onDeleted = vi.fn();
    render(<Harness mode="delete" onDeleted={onDeleted} />);
    expect((document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction') ?? null)).toBe('delete-confirmation');
  });

  it('deletes only once the name is typed, then tells the page', async () => {
    deleteVault.mockResolvedValue('deleted');
    const onDeleted = vi.fn();
    render(<Harness mode="delete" onDeleted={onDeleted} />);
    expect(screen.getByText('all shares, access requests, and collaborator permissions')).toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'delete vault' });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText('My vault'), { target: { value: 'My vault' } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(vault));
    expect(deleteVault).toHaveBeenCalledWith(vault);
    expect(screen.getByTestId('targets').textContent).toBe('- -');
  });

  it("doesn't tell the page when the delete didn't happen", async () => {
    deleteVault.mockResolvedValue('failed');
    const onDeleted = vi.fn();
    render(<Harness mode="delete" onDeleted={onDeleted} />);
    fireEvent.change(screen.getByPlaceholderText('My vault'), { target: { value: 'My vault' } });
    fireEvent.click(screen.getByRole('button', { name: 'delete vault' }));
    await waitFor(() => expect(deleteVault).toHaveBeenCalled());
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('archives once the name is typed and passes on the archived vault', async () => {
    const archived = { ...vault, archived_at: 'now' } as Vault;
    archiveVault.mockResolvedValue(archived);
    const onArchived = vi.fn();
    render(<Harness mode="archive" onArchived={onArchived} />);
    const confirm = screen.getByRole('button', { name: 'archive_vault' });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText('My vault'), { target: { value: 'My vault' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(onArchived).toHaveBeenCalledWith(archived));
  });

  it('cancelling clears what was typed', () => {
    render(<Harness mode="delete" />);
    fireEvent.change(screen.getByPlaceholderText('My vault'), { target: { value: 'My v' } });
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    expect(screen.getByTestId('targets').textContent).toBe('- -');
  });
});
