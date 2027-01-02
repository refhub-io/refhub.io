import { Library } from 'lucide-react';
import { MobileMenuButton } from '@/components/layout/MobileMenuButton';
import { LIBRARY_OWNERS, type LibraryOwner, type LibraryOwnerCounts } from '@/lib/libraryOwner';
import { cn } from '@/lib/utils';

/**
 * the_library's hero, in the codex and researchers pages' treatment: the name, a one-line subtitle,
 * and which papers to show (all, mine, shared) with how many papers each holds. "mine" counts as the
 * researchers tab does. The choice row waits, its height kept, until the counts are in.
 */
export function LibraryHero({ owner, counts, onOwner, onMobileMenuOpen }: {
  owner: LibraryOwner;
  counts: LibraryOwnerCounts | null;
  onOwner: (owner: LibraryOwner) => void;
  onMobileMenuOpen?: () => void;
}) {
  return (
    <div className="relative w-full border-b border-border bg-gradient-to-b from-primary/10 to-background">
      {onMobileMenuOpen && <MobileMenuButton onClick={onMobileMenuOpen} className="absolute top-2 left-2 z-10 sm:top-4 sm:left-4" />}
      <div className="px-4 lg:px-8 py-4 sm:py-10 text-center">
        <div className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 border border-primary/20 mb-4">
          <Library className="w-3.5 h-3.5 text-primary" />
          <span className="text-xs font-medium text-primary font-mono">your_papers</span>
        </div>
        <h1 className="px-9 sm:px-0 text-xl sm:text-4xl font-bold mb-2 sm:mb-3 font-mono [overflow-wrap:anywhere]">
          <span className="text-gradient">the_library</span>
        </h1>
        <p className="text-muted-foreground font-mono text-sm sm:text-base max-w-2xl mx-auto mb-3 sm:mb-5">
          // your papers • and those shared with you
        </p>
        {/* hidden (its height kept) until the counts are in, then faded in: a count arriving never moves the row */}
        <div
          role="radiogroup"
          aria-label="show"
          aria-busy={counts ? undefined : true}
          className={cn('inline-flex flex-wrap justify-center gap-2 motion-safe:transition-opacity motion-safe:duration-300', !counts && 'opacity-0')}
        >
          {LIBRARY_OWNERS.map((s) => {
            const chosen = s === owner;
            return (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={chosen}
                onClick={() => onOwner(s)}
                className={cn(
                  'inline-flex items-center gap-1.5 leading-none text-xs font-mono px-3 py-1.5 rounded-full border transition-colors',
                  chosen ? 'bg-primary/20 border-primary/50 text-primary' : 'border-border text-muted-foreground hover:text-foreground',
                )}
              >
                {s}
                <strong data-count className="tabular-nums font-bold">{counts ? counts[s].toLocaleString() : '0'}</strong>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
