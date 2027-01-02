import { LETTER_TINT, letterOf, type TintRole } from '@/lib/mergeTint';
import type { Side } from '@/lib/dupeMerge';
import { cn } from '@/lib/utils';

/** A paper's letter in a duplicate pair (A or B), tinted by its role: kept, merged away, or neither. */
export function PaperLetter({ side, role = 'neutral', className }: { side: Side; role?: TintRole | 'neutral'; className?: string }) {
  return (
    <span
      data-letter
      className={cn('inline-flex size-5 shrink-0 items-center justify-center rounded-md border font-mono text-[11px] font-bold leading-none', LETTER_TINT[role], className)}
    >
      {letterOf(side)}
    </span>
  );
}
