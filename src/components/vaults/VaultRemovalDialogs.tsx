// The confirmations before deleting or archiving a vault: each asks for the vault's name, and
// says what it does (#266; the vault page and the dashboard each had a copy).
import { useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useVaultLifecycle } from '@/hooks/useVaultLifecycle';
import type { Vault } from '@/types/database';
import { BibbiReaction } from '@/components/bibbi/BibbiReaction';

interface VaultRemovalDialogsProps {
  /** The vault to confirm deleting, or null. */
  deleteTarget: Vault | null;
  onDeleteTargetChange: (vault: Vault | null) => void;
  /** The vault to confirm archiving, or null. */
  archiveTarget: Vault | null;
  onArchiveTargetChange: (vault: Vault | null) => void;
  /** After a vault is deleted. */
  onDeleted?: (vault: Vault) => void;
  /** After a vault is archived, with the archived vault. */
  onArchived?: (vault: Vault) => void;
}

export function VaultRemovalDialogs({
  deleteTarget, onDeleteTargetChange, archiveTarget, onArchiveTargetChange, onDeleted, onArchived,
}: VaultRemovalDialogsProps) {
  const { deleteVault, archiveVault } = useVaultLifecycle();
  const [deleteName, setDeleteName] = useState('');
  const [archiveName, setArchiveName] = useState('');

  const closeDelete = () => { onDeleteTargetChange(null); setDeleteName(''); };
  const closeArchive = () => { onArchiveTargetChange(null); setArchiveName(''); };

  // The button closes the dialog as it's clicked, so the vault is read first. deleteVault and
  // archiveVault check that the user owns it, and report a failure themselves.
  const confirmDelete = async () => {
    const vault = deleteTarget;
    if (!vault) return;
    const result = await deleteVault(vault);
    closeDelete();
    if (result === 'deleted') onDeleted?.(vault);
  };
  const confirmArchive = async () => {
    const vault = archiveTarget;
    if (!vault) return;
    const archived = await archiveVault(vault);
    if (!archived) return;
    closeArchive();
    onArchived?.(archived);
  };

  return (
    <>
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) closeDelete(); }}>
        <AlertDialogContent className="border-2 bg-card/95 backdrop-blur-xl">
          <AlertDialogHeader className="overflow-visible sm:text-center">
            <BibbiReaction mood="delete-confirmation" size="lg" className="mx-auto" />
            <AlertDialogTitle className="text-xl font-bold text-destructive">delete vault?</AlertDialogTitle>
          </AlertDialogHeader>
          <div className="px-6 pb-4">
            <div className="text-sm space-y-3">
              <p className="text-foreground">
                Delete <span className="font-bold text-destructive">"{deleteTarget?.name}"</span> permanently.
              </p>
              <p className="text-muted-foreground">
                This removes:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-1 ml-2">
                <li>all annotated publications in this vault</li>
                <li>all tags and relationships</li>
                <li>all shares, access requests, and collaborator permissions</li>
                <li>all vault settings and metadata</li>
              </ul>
              <p className="text-muted-foreground">
                Original papers remain in your all_papers collection.
              </p>
              <p className="text-destructive font-bold mt-3">
                This action cannot be undone.
              </p>
              <div className="space-y-1 pt-1">
                <p className="text-muted-foreground">
                  Type the vault name to confirm.
                </p>
                <input
                  type="text"
                  value={deleteName}
                  onChange={(e) => setDeleteName(e.target.value)}
                  placeholder={deleteTarget?.name ?? ''}
                  className="h-10 w-full rounded-md border border-destructive/50 bg-background px-3 py-2 text-sm font-mono outline-none overflow-hidden transition-colors placeholder:text-muted-foreground/50 hover:border-destructive/50 focus:border-destructive focus:ring-2 focus:ring-destructive/20 focus:ring-offset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/20 focus-visible:ring-offset-0"
                />
              </div>
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel className="font-mono">cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deleteName !== deleteTarget?.name}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 font-mono disabled:opacity-40"
            >
              delete vault
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!archiveTarget} onOpenChange={(open) => { if (!open) closeArchive(); }}>
        <AlertDialogContent className="border-2 bg-card/95 backdrop-blur-xl">
          <AlertDialogHeader className="overflow-visible">
            <AlertDialogTitle className="text-xl font-bold">archive vault?</AlertDialogTitle>
          </AlertDialogHeader>
          <div className="px-6 pb-4">
            <div className="text-sm space-y-3">
              <p className="text-foreground">
                Archive <span className="font-bold">"{archiveTarget?.name}"</span>.
              </p>
              <p className="text-muted-foreground">
                The vault and everything in it stay exactly as visible as they are now, but become permanently read-only:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-1 ml-2">
                <li>no papers can be added, removed, or edited</li>
                <li>no tags, notes, or metadata can change</li>
                <li>no collaborators can be added or removed</li>
              </ul>
              <p className="font-bold mt-3">
                This cannot be undone. There is no way to unarchive a vault.
              </p>
              <div className="space-y-1 pt-1">
                <p className="text-muted-foreground">
                  Type the vault name to confirm.
                </p>
                <input
                  type="text"
                  value={archiveName}
                  onChange={(e) => setArchiveName(e.target.value)}
                  placeholder={archiveTarget?.name ?? ''}
                  className="h-10 w-full rounded-md border border-destructive/50 bg-background px-3 py-2 text-sm font-mono outline-none overflow-hidden transition-colors placeholder:text-muted-foreground/50 hover:border-destructive/50 focus:border-destructive focus:ring-2 focus:ring-destructive/20 focus:ring-offset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/20 focus-visible:ring-offset-0"
                />
              </div>
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel className="font-mono">cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmArchive}
              disabled={archiveName !== archiveTarget?.name}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 font-mono disabled:opacity-40"
            >
              archive_vault
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
