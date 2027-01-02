import { ExternalLink } from 'lucide-react';
import type { Side } from '@/lib/dupeMerge';
import { cn } from '@/lib/utils';

/** The two sides' stored pdfs while a pair is open: still being checked, couldn't be, or id → url. */
export type StoredPdfs = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; urls: Record<string, string> };

/** A link that opens a pdf or page in a new tab, beside a choice (never inside its button). */
export function OpenLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-1 font-mono text-[11px] text-primary underline-offset-2 hover:underline"
    >
      {label} <ExternalLink aria-hidden className="h-3 w-3" />
    </a>
  );
}

/**
 * The stored pdfs in a merge. Both sides have one: the person picks which stays, each with a link to
 * open and compare (the kept side's by default). One side has one: it stays with the kept side, said
 * with a link. Neither: nothing shows. While they're checked, one line; the merge waits.
 */
export function MergePdfChoice({ pdfs, leftId, rightId, survivor, pdfSide, onPick, inVault }: {
  pdfs: StoredPdfs;
  leftId: string;
  rightId: string;
  survivor: Side;
  pdfSide: Side;
  onPick: (side: Side) => void;
  inVault: boolean;
}) {
  const noun = inVault ? 'copy' : 'paper';
  const role = (side: Side) => (side === survivor ? `the kept ${noun}'s` : inVault ? "the merged-away copy's" : "the duplicate's");
  if (pdfs.state === 'loading') return <p className="text-xs text-muted-foreground">// checking stored pdfs…</p>;
  if (pdfs.state === 'error') return <p className="text-xs text-muted-foreground">// couldn't check the stored pdfs: {pdfs.message}. the kept {noun}'s stays if both have one.</p>;
  const url = (side: Side) => pdfs.urls[side === 'left' ? leftId : rightId];
  const sides = (['left', 'right'] as Side[]).filter((side) => url(side));
  if (sides.length === 0) return null;
  if (sides.length === 1) {
    return (
      <p data-testid="merge-pdf-note" className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        // {role(sides[0])} stored pdf {sides[0] === survivor ? 'stays' : 'carries over'}
        <OpenLink href={url(sides[0])!} label="open pdf" />
      </p>
    );
  }
  return (
    <div data-testid="merge-pdf-choice" className="rounded-lg border-2 p-2 text-xs">
      <p className="mb-1 font-semibold">// both {noun === 'copy' ? 'copies' : 'papers'} have a stored pdf: pick which to keep</p>
      {sides.map((side) => {
        const selected = pdfSide === side;
        return (
          <div key={side} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onPick(side)}
              aria-pressed={selected}
              className={cn('block min-w-0 flex-1 rounded border px-2 py-1 text-left', selected ? 'border-primary bg-primary/10' : 'border-transparent hover:bg-muted')}
            >
              keep {role(side)} pdf
            </button>
            <OpenLink href={url(side)!} label="open pdf" />
          </div>
        );
      })}
      <p className="mt-1 text-muted-foreground">the other's file stays in your drive.</p>
    </div>
  );
}
