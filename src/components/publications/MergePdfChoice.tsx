import { ExternalLink } from 'lucide-react';
import type { Side } from '@/lib/dupeMerge';
import { cn } from '@/lib/utils';
import { TINT, letterOf } from '@/lib/mergeTint';
import { PaperLetter } from './PaperLetter';

/** The two sides' stored pdfs while a pair is open: still being checked, couldn't be, or id → url. */
export type StoredPdfs = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; urls: Record<string, string> };

/** A link that opens a pdf or page in a new tab, beside a choice (never inside its button). */
export function OpenLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 font-mono text-[11px] text-primary underline-offset-2 hover:underline"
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
  // a side's role in a word: the kept one, or the one merged into it
  const role = (side: Side) => (side === survivor ? 'kept' : inVault ? 'merged away' : 'duplicate');
  const letter = (side: Side) => <PaperLetter side={side} role={side === survivor ? 'keep' : 'merge'} />;
  if (pdfs.state === 'loading') return <p className="text-xs text-muted-foreground">// checking pdfs…</p>;
  if (pdfs.state === 'error') return <p className="text-xs text-muted-foreground" title={`if both have one, the kept ${noun}'s stays`}>// couldn't check the pdfs: {pdfs.message}</p>;
  const url = (side: Side) => pdfs.urls[side === 'left' ? leftId : rightId];
  const sides = (['left', 'right'] as Side[]).filter((side) => url(side));
  if (sides.length === 0) return null;
  if (sides.length === 1) {
    return (
      <p data-testid="merge-pdf-note" className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        // {letter(sides[0])} pdf {sides[0] === survivor ? 'stays' : 'carries over'}
        <OpenLink href={url(sides[0])!} label="open pdf" />
      </p>
    );
  }
  return (
    <div data-testid="merge-pdf-choice" className="rounded-xl border-2 p-2 text-xs">
      <p className="mb-1 font-semibold" title="both have a stored pdf; the other's file stays in your drive">// which pdf to keep</p>
      {sides.map((side) => {
        const selected = pdfSide === side;
        return (
          <div key={side} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onPick(side)}
              aria-pressed={selected}
              aria-label={`${letterOf(side)} ${role(side)}`}
              className={cn('flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-2 py-1.5 text-left', selected ? TINT.keep : 'border-transparent hover:bg-muted')}
            >
              {letter(side)}
              <span>{role(side)}</span>
            </button>
            <OpenLink href={url(side)!} label="open pdf" />
          </div>
        );
      })}
    </div>
  );
}
