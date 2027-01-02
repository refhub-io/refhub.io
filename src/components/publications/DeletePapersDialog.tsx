import { useEffect, useMemo, useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Checkbox } from '@/components/ui/checkbox';
import type { DeletionVault } from '@/lib/paperDeletion';
import { BibbiReaction } from '@/components/bibbi/BibbiReaction';

interface DeletePapersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The papers being deleted ("all papers" entries). */
  papers: { id: string; title: string }[];
  /** The vaults they're in (deletionVaults). */
  vaults: DeletionVault[];
  /** Called with the vaults to delete the papers from. Every deletable vault chosen means everywhere. */
  onConfirm: (chosenVaultIds: Set<string>) => void;
}

/**
 * Deleting from "all papers" (#338): the paper goes from every vault it's in, unless the user
 * unchecks some. Vaults shared with them as viewer are listed but keep their copy.
 */
export function DeletePapersDialog({ open, onOpenChange, papers, vaults, onConfirm }: DeletePapersDialogProps) {
  const deletable = useMemo(() => vaults.filter((v) => v.canDelete), [vaults]);
  const viewOnly = useMemo(() => vaults.filter((v) => !v.canDelete), [vaults]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (open) setChosen(new Set(deletable.map((v) => v.vault.id)));
  }, [open, deletable]);

  const everywhere = chosen.size === deletable.length;
  const single = papers.length === 1;
  const what = single ? `"${papers[0]?.title ?? ''}"` : `${papers.length} papers`;
  const toggle = (id: string) => setChosen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="border-2 bg-card/95 backdrop-blur-xl">
        <AlertDialogHeader className="sm:text-center">
          <BibbiReaction mood="delete-confirmation" size="lg" className="mx-auto" />
          <AlertDialogTitle className="text-xl font-bold font-mono">{single ? 'delete_paper?' : 'delete_papers?'}</AlertDialogTitle>
          <AlertDialogDescription className="font-mono text-sm break-words">
            {deletable.length === 0
              ? `// this_will_permanently_delete ${what}`
              : everywhere
                ? `// this_will_delete ${what} from the_library and from ${deletable.length} vault${deletable.length === 1 ? '' : 's'}`
                : `// this_will_remove ${what} from ${chosen.size} vault${chosen.size === 1 ? '' : 's'}, and keep ${single ? 'it' : 'them'} in the_library and the others`}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {deletable.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between font-mono text-xs text-muted-foreground">
              <span>// remove_from</span>
              <button
                type="button"
                className="text-primary hover:underline"
                onClick={() => setChosen(everywhere ? new Set() : new Set(deletable.map((v) => v.vault.id)))}
              >
                {everywhere ? 'select_none' : 'select_all'}
              </button>
            </div>
            <ul className="max-h-48 overflow-y-auto space-y-1 rounded-lg border p-2">
              {deletable.map(({ vault, paperCount, shared }) => (
                <li key={vault.id}>
                  <label className="flex items-center gap-2 font-mono text-xs cursor-pointer">
                    <Checkbox checked={chosen.has(vault.id)} onCheckedChange={() => toggle(vault.id)} />
                    <span className="truncate">{vault.name}</span>
                    {!single && <span className="text-muted-foreground">({paperCount})</span>}
                    {shared && <span className="text-muted-foreground">· shared, removes it for everyone in it</span>}
                  </label>
                </li>
              ))}
            </ul>
            {viewOnly.length > 0 && (
              <p className="font-mono text-xs text-muted-foreground break-words">
                {`// stays_in ${viewOnly.map((v) => v.vault.name).join(', ')} (view_only)`}
              </p>
            )}
            <p className="font-mono text-xs text-muted-foreground">
              // to remove it from one vault only, uncheck the others, or open that vault and remove it there
            </p>
          </div>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel className="font-mono">cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => onConfirm(chosen)}
            disabled={deletable.length > 0 && chosen.size === 0}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90 font-mono"
          >
            {deletable.length === 0 || everywhere
              ? `delete_everywhere${single ? '' : `(${papers.length})`}`
              : `remove_from_${chosen.size}_vault${chosen.size === 1 ? '' : 's'}`}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
