import { forwardRef } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SSPaper } from '@/lib/semanticScholar';



/** The manual form's title search (#308): the button beside the title, and the matches under it. */
export const ManualTitleSearchButton = forwardRef<HTMLButtonElement, { title: string; searching: boolean; onSearch: () => void }>(
  ({ title, searching, onSearch }, ref) => (
    <Button ref={ref} type="button" variant="outline" onClick={onSearch} disabled={searching || title.trim().length < 2}
      title="search semantic scholar and openalex for this title" className="font-mono text-xs shrink-0">
      {searching ? 'searching...' : 'find_by_title'}
    </Button>
  ),
);
ManualTitleSearchButton.displayName = 'ManualTitleSearchButton';

export function ManualTitleSearchResults({ matches, error, onPick, onClose }: {
  matches: SSPaper[] | null;
  error: string | null;
  onPick: (paper: SSPaper) => void;
  onClose: () => void;
}) {
  if (!matches && !error) return null;
  return (
    <div className="space-y-1 rounded-lg border border-border bg-muted/20 p-2" data-testid="manual-title-matches">
      <div className="flex items-center justify-between gap-2 px-1">
        <p className="font-mono text-xs text-muted-foreground">
          {error ? `// search failed: ${error}` : matches!.length === 0 ? '// no matches found' : `// ${matches!.length}_matches • pick one to fill the form`}
        </p>
        <Button type="button" variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={onClose} aria-label="close matches">
          <X className="h-3 w-3" />
        </Button>
      </div>
      {matches && matches.length > 0 && (
        <ul className="space-y-1">
          {matches.map((paper) => {
            const meta = [
              paper.authors.length > 0 && `${paper.authors[0].name}${paper.authors.length > 1 ? ' et al.' : ''}`,
              paper.year,
              paper.venue,
            ].filter(Boolean).join(' • ');
            return (
              <li key={paper.paperId}>
                <button type="button" onClick={() => onPick(paper)}
                  className="w-full rounded-md px-2 py-1.5 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <span className="block text-sm text-foreground">{paper.title}</span>
                  {(meta || paper.externalIds?.DOI) && (
                    <span className="block font-mono text-xs text-muted-foreground">
                      {meta}{paper.externalIds?.DOI && `${meta ? ' • ' : ''}doi:${paper.externalIds.DOI}`}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
