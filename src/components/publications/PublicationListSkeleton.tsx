import { Skeleton } from '@/components/ui/skeleton';

// Placeholders shaped like the paper list to come, so the page keeps its layout while the papers load:
// cards with the real card's frame, padding, selection circle, title and authors line, or the table's
// header and rows. Widths vary from row to row the way real titles do.
const TITLE_WIDTHS = ['w-2/3', 'w-1/2', 'w-3/4', 'w-2/5', 'w-3/5', 'w-1/2'];
const META_WIDTHS = ['w-28', 'w-40', 'w-32', 'w-24', 'w-36', 'w-28'];

function SkeletonCard({ index }: { index: number }) {
  return (
    <div data-skeleton-card className="pb-3 sm:pb-4">
      <div className="panel-surface rounded-lg border-2 border-border bg-card shadow-panel">
        <div className="p-3 sm:p-5">
          <div className="flex items-start gap-2 sm:gap-4">
            <Skeleton data-skeleton-part="select" className="size-6 shrink-0 rounded-full sm:mt-1" />
            <div className="flex-1 min-w-0">
              <Skeleton data-skeleton-part="title" className={`h-5 sm:h-6 ${TITLE_WIDTHS[index % TITLE_WIDTHS.length]}`} />
              <Skeleton data-skeleton-part="meta" className={`mt-2 h-3.5 sm:h-4 ${META_WIDTHS[index % META_WIDTHS.length]}`} />
              {/* the reading state and favourite buttons, bottom right */}
              <div className="mt-4 flex justify-end gap-2">
                <Skeleton className="h-8 w-24 rounded-lg" />
                <Skeleton className="size-8 rounded-lg" />
              </div>
            </div>
            {/* the actions menu, top right on phones */}
            <Skeleton className="h-5 w-1.5 shrink-0 rounded-full sm:hidden" />
          </div>
        </div>
      </div>
    </div>
  );
}

const COLUMNS = 'grid grid-cols-[3rem_minmax(0,2.2fr)_minmax(0,1fr)_4.5rem] md:grid-cols-[3rem_minmax(0,2.2fr)_minmax(0,1.2fr)_4.5rem_minmax(0,1.2fr)_minmax(0,1fr)] items-center';

function SkeletonTable() {
  return (
    <div className="w-full overflow-hidden rounded-lg border border-border">
      <div data-skeleton-table-header className={`${COLUMNS} h-12 border-b bg-muted/30 px-4`}>
        <span />
        <Skeleton className="h-3 w-10" />
        <Skeleton className="h-3 w-14" />
        <Skeleton className="h-3 w-8" />
        <Skeleton className="hidden h-3 w-14 md:block" />
        <Skeleton className="hidden h-3 w-10 md:block" />
      </div>
      {TITLE_WIDTHS.concat(TITLE_WIDTHS.slice(0, 2)).map((width, i) => (
        <div key={i} data-skeleton-row className={`${COLUMNS} h-[67px] border-b border-border px-4 last:border-b-0`}>
          <Skeleton className="size-6 rounded-full" />
          <Skeleton className={`h-4 ${width}`} />
          <Skeleton className={`h-4 ${META_WIDTHS[i % META_WIDTHS.length]} max-w-full`} />
          <Skeleton className="h-4 w-10" />
          <Skeleton className="hidden h-4 w-24 max-w-full md:block" />
          <Skeleton className="hidden h-5 w-20 rounded-full md:block" />
        </div>
      ))}
    </div>
  );
}

/** The paper list's placeholder. Inside a larger skeleton that already says it's loading, pass no message. */
export function PublicationListSkeleton({ mode, message }: { mode: 'cards' | 'table'; message?: string }) {
  const status = message ? { role: 'status', 'aria-busy': true, 'aria-live': 'polite' as const } : { 'aria-hidden': true };
  return (
    <div {...status} className={mode === 'cards' ? 'max-w-4xl mx-auto' : undefined}>
      {message && <span className="sr-only">{`// ${message}`}</span>}
      {mode === 'cards'
        ? Array.from({ length: 6 }, (_, i) => <SkeletonCard key={i} index={i} />)
        : <SkeletonTable />}
    </div>
  );
}
