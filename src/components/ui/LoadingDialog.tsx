import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { PageLoader } from '@/components/ui/loading';
import { cn } from '@/lib/utils';

/**
 * A dialog that opens at once with the loader, for one whose content has to load first (a whole
 * vault for analytics, the whole library for duplicates): without it, nothing happened on click
 * until the data arrived, which read as a broken button. Give it the real dialog's frame
 * (`className`), so the swap doesn't move anything.
 */
export function LoadingDialog({ open, onOpenChange, title, message, className }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  message: string;
  className?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn('flex items-center justify-center', className)}>
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">loading</DialogDescription>
        <PageLoader message={message} />
      </DialogContent>
    </Dialog>
  );
}
