import { Skeleton } from '@/components/ui/skeleton';
import { KbdFooterHint } from '@/components/ui/KbdHint';
import { PublicationListSkeleton } from '@/components/publications/PublicationListSkeleton';
import { storedViewMode } from '@/hooks/useViewSettingsPersistence';

// The vault pages' layout before the vault arrives. Each band uses the real band's wrapper classes and
// each placeholder the height of what replaces it (a 22px badge, 32px or 40px buttons, a 32px title
// line, the 36px search field), so the page keeps its shape: the top bar (badges, last update,
// buttons; on the public page the description too), the list's title and toolbar, the keyboard
// hints row, then paper cards or table rows. The real page replaces it whole.
export function VaultPageSkeleton({ variant, message }: { variant: 'vault' | 'public'; message: string }) {
  const isPublic = variant === 'public';
  return (
    <div role="status" aria-busy="true" aria-live="polite" className="flex-1 min-w-0 flex flex-col">
      <span className="sr-only">{`// ${message}`}</span>

      <div data-skeleton-band="top-bar" className={isPublic ? 'border-b-2 border-border bg-card/50' : 'border-b border-border bg-card/50 shrink-0'}>
        <div className={isPublic ? 'px-4 py-3' : 'px-3 sm:px-4 py-1.5 sm:py-3'}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className={`flex items-center min-w-0 flex-wrap ${isPublic ? 'gap-2' : 'gap-1 sm:gap-2'}`}>
              <Skeleton className="h-[22px] w-20 rounded-full" />
              <Skeleton className="h-[22px] w-20 rounded-full" />
              {/* last update: its own row on phones on the public page; hidden below 380px on the vault page */}
              {isPublic
                ? <span className="flex h-4 w-full items-center sm:w-auto"><Skeleton className="h-3.5 w-48 sm:w-64" /></span>
                : <span className="hidden h-4 items-center min-[380px]:flex"><Skeleton className="h-3.5 w-16 sm:w-64" /></span>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isPublic ? (
                <>
                  <Skeleton className="size-10 sm:h-8 sm:w-10" />
                  <Skeleton className="size-10 sm:h-8 sm:w-44" />
                  <Skeleton className="hidden h-8 w-24 sm:block" />
                  <Skeleton className="hidden h-8 w-14 sm:block" />
                </>
              ) : (
                <>
                  <Skeleton className="size-10 sm:h-8 sm:w-14" />
                  <Skeleton className="size-10 sm:h-8 sm:w-14" />
                  <Skeleton className="size-10 sm:h-8 sm:w-10" />
                  <Skeleton className="hidden h-8 w-28 sm:block" />
                  <Skeleton className="hidden h-8 w-32 sm:block" />
                </>
              )}
            </div>
          </div>
          {isPublic && (
            <div data-skeleton-part="description" className="mt-2 mb-1">
              <span className="flex h-5 items-center"><Skeleton className="h-3.5 w-full max-w-2xl" /></span>
              <span className="flex h-5 items-center sm:hidden"><Skeleton className="h-3.5 w-2/3" /></span>
            </div>
          )}
        </div>
      </div>

      <div data-skeleton-band="list-header" className="lg:bg-card/50 lg:border-b-2 lg:border-border lg:px-8 lg:py-4">
        <div className="flex items-center gap-1 sm:gap-3 bg-card/95 px-3 sm:px-4 pt-2 lg:bg-transparent lg:p-0">
          <Skeleton className="size-10 shrink-0 lg:hidden" />
          <div className="flex-1 min-w-0">
            <div className="flex h-6 items-center gap-2 sm:h-[25px] lg:h-8">
              <Skeleton className="hidden size-4 rounded-md sm:block" />
              <Skeleton className="h-4 w-40 sm:h-5 sm:w-64 lg:h-6 lg:w-72" />
            </div>
            <span className="mt-0.5 flex h-[15px] items-center sm:mt-1"><Skeleton className="h-3 w-16" /></span>
          </div>
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <Skeleton className="hidden h-9 w-36 lg:block" />
            <Skeleton className="hidden h-9 w-36 lg:block" />
            <Skeleton className="size-10 sm:size-9 lg:hidden" />
            <Skeleton className="size-10 sm:h-9 sm:w-28" />
          </div>
        </div>
        <div data-skeleton-band="search" className="mobile-search-bar px-3 sm:px-4 lg:px-0 lg:mt-5 flex gap-1.5 sm:gap-3 items-center">
          <div className="flex flex-1 min-w-0 sm:min-w-[220px] items-center lg:h-[38px]">
            <Skeleton className="h-10 w-full rounded-lg sm:h-9" />
          </div>
          <Skeleton className="size-10 sm:h-9 sm:w-24" />
          <Skeleton className="hidden h-9 w-24 sm:block" />
          <Skeleton className="size-10 sm:h-9 sm:w-36" />
        </div>
      </div>

      {/* the real list keeps this row's space while it has no papers, then shows it */}
      <KbdFooterHint className="shrink-0 hidden md:flex invisible" />

      <div className="flex-1 overflow-hidden p-3 sm:p-4 lg:p-8">
        <PublicationListSkeleton mode={storedViewMode()} />
      </div>
    </div>
  );
}
