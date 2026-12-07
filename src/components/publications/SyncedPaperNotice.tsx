import { useEffect, useState } from 'react';
import { Link2Off } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { SpinnerLoader } from '@/components/ui/loading';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { detachVaultPublication, fetchPaperSyncSource, type PaperSyncSource } from '@/lib/paperWrites';
import { handleError, showToast } from '@/lib/toast';

interface SyncedPaperNoticeProps {
  /** The vault copy being edited. */
  publicationId: string;
  /** After detaching: the copy as saved (its new detached_at and library record). */
  onDetached: (patch: { detached_at: string | null; original_publication_id: string | null }) => void;
}

/**
 * In the paper dialog, for a copy in your own vault that follows someone else's paper (#298): says
 * so, and offers to detach it into a paper of your own. Shows nothing for any other paper.
 */
export function SyncedPaperNotice({ publicationId, onDetached }: SyncedPaperNoticeProps) {
  const [source, setSource] = useState<PaperSyncSource | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [detaching, setDetaching] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSource(null);
    fetchPaperSyncSource(supabase, publicationId).then(
      (loaded) => { if (!cancelled) setSource(loaded); },
      // A hint: if it can't be read, the dialog works as before, without it.
      () => {},
    );
    return () => { cancelled = true; };
  }, [publicationId]);

  if (!source?.synced) return null;
  const owner = source.owner?.display_name || (source.owner?.username ? `@${source.owner.username}` : 'its owner');

  const detach = async () => {
    setDetaching(true);
    try {
      const saved = await detachVaultPublication(supabase, publicationId);
      onDetached({
        detached_at: (saved.detached_at as string | null) ?? null,
        original_publication_id: (saved.original_publication_id as string | null) ?? null,
      });
      setSource({ synced: false, owner: null });
      showToast({ title: 'paper_detached', description: 'This copy is a paper of your own now: edits no longer sync with the shared one.' });
    } catch (error) {
      handleError(error, 'detaching the paper');
    } finally {
      setDetaching(false);
      setConfirming(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1.5 text-xs font-mono text-muted-foreground">
        <span>// synced_with {owner}: their edits reach this copy, and yours reach theirs</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 px-2.5 text-xs font-mono"
          onClick={() => setConfirming(true)}
          disabled={detaching}
        >
          {detaching ? <SpinnerLoader className="w-3 h-3 mr-1.5" /> : <Link2Off className="w-3 h-3 mr-1.5" />}
          detach
        </Button>
      </div>

      <AlertDialog open={confirming} onOpenChange={(open) => { if (!detaching) setConfirming(open); }}>
        <AlertDialogContent className="border-2 bg-card/95 backdrop-blur-xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-bold font-mono">detach_paper?</AlertDialogTitle>
          </AlertDialogHeader>
          <div className="px-6 pb-2 space-y-2 text-sm text-muted-foreground">
            <p>This copy becomes a paper of your own.</p>
            <ul className="list-disc list-inside space-y-1">
              <li>edits to {owner}'s paper no longer reach it, and yours no longer reach theirs</li>
              <li>its tags, notes, relations and PDF stay as they are</li>
            </ul>
            <p>It can't be linked back afterwards.</p>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel className="font-mono" disabled={detaching}>cancel</AlertDialogCancel>
            <AlertDialogAction
              className="font-mono"
              disabled={detaching}
              onClick={(event) => { event.preventDefault(); void detach(); }}
            >
              {detaching ? 'detaching...' : 'detach'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
