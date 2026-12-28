import { lazy, Suspense } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Publication, PublicationRelation, Tag, PublicationTag } from '@/types/database';
import { ErrorBoundary } from '@/components/errors/ErrorBoundary';
import { importWithReload } from '@/lib/chunkReload';

/** The analytics dialog's frame, shared with its loading dialog (LoadingDialog) so nothing moves. */
export const ANALYTICS_DIALOG_FRAME = 'dialog-mobile-safe-header w-full max-w-none h-[100dvh] max-h-[100dvh] m-0 border-0 rounded-none sm:w-[95vw] sm:max-w-[95vw] sm:h-[92vh] sm:max-h-[92vh] sm:border-2 sm:rounded-2xl flex flex-col bg-card/95 backdrop-blur-xl p-3 sm:p-5';

const RelationshipGraphPanel = lazy(importWithReload(() =>
  import('./RelationshipGraph').then((m) => ({ default: m.RelationshipGraphPanel }))
));
const PublicationTimeline = lazy(importWithReload(() =>
  import('./PublicationTimeline').then((m) => ({ default: m.PublicationTimeline }))
));
const TagTreemap = lazy(importWithReload(() =>
  import('./TagTreemap').then((m) => ({ default: m.TagTreemap }))
));

interface CollectionAnalyticsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  publications: Publication[];
  relations: PublicationRelation[];
  tags: Tag[];
  publicationTags: PublicationTag[];
  onSelectPublication?: (publication: Publication) => void;
}

function PanelFallback() {
  return (
    <div className="w-full h-full flex items-center justify-center text-muted-foreground font-mono text-sm">
      // loading...
    </div>
  );
}

export function CollectionAnalytics({
  open,
  onOpenChange,
  publications,
  relations,
  tags,
  publicationTags,
  onSelectPublication,
}: CollectionAnalyticsProps) {
  const relCount = relations.length;
  const tagCount = tags.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={ANALYTICS_DIALOG_FRAME}>
        <DialogHeader className="pb-1 shrink-0">
          <DialogTitle className="text-lg sm:text-xl font-bold flex flex-col sm:flex-row items-start sm:items-center gap-2 font-mono">
            <span className="whitespace-nowrap">// vault_analytics</span>
            <Badge variant="outline" className="font-mono text-xs whitespace-nowrap">
              {publications.length}_papers • {relCount}_links • {tagCount}_tags
            </Badge>
          </DialogTitle>
        </DialogHeader>

        {/* Grid layout — graph + tags on top, timeline on bottom. The other panels have fixed heights,
            so the graph's row has a minimum: on a short screen the panels scroll instead of squeezing it. */}
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 sm:grid-cols-[3fr_2fr] grid-rows-[minmax(200px,1fr)_auto] sm:grid-rows-[minmax(200px,1fr)_200px] gap-3">
          {/* Top-left: relationship graph */}
          <div className="min-h-0 min-w-0 order-1">
            <ErrorBoundary variant="panel">
              <Suspense fallback={<PanelFallback />}>
                <RelationshipGraphPanel
                  publications={publications}
                  relations={relations}
                  onSelectPublication={onSelectPublication}
                />
              </Suspense>
            </ErrorBoundary>
          </div>

          {/* Top-right: tag treemap */}
          <div className="min-h-0 min-w-0 order-2 sm:order-2 h-[200px] sm:h-auto">
            <ErrorBoundary variant="panel">
              <Suspense fallback={<PanelFallback />}>
                <TagTreemap tags={tags} publicationTags={publicationTags} />
              </Suspense>
            </ErrorBoundary>
          </div>

          {/* Bottom: timeline (full width) */}
          <div className="min-h-0 min-w-0 order-3 sm:col-span-2 h-[180px] sm:h-auto">
            <ErrorBoundary variant="panel">
              <Suspense fallback={<PanelFallback />}>
                <PublicationTimeline publications={publications} />
              </Suspense>
            </ErrorBoundary>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
