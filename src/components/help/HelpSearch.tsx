import { useEffect, useId, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { highlightParts, searchHelp, type HelpEntry, type HelpHit } from '@/lib/helpSearch';
import { cn } from '@/lib/utils';
import { BibbiReaction } from '@/components/bibbi/BibbiReaction';

/**
 * The help center's search box and its results, across every tab. The query belongs to the caller,
 * so the home tab and the header share one box. Arrow keys move through the results, Enter opens one,
 * Escape clears the text (the help center closes on a second Escape).
 */
export function HelpSearch({ index, query, onQueryChange, onChoose, onOpenFaq, autoFocus, className }: {
  index: HelpEntry[];
  query: string;
  onQueryChange: (query: string) => void;
  onChoose: (hit: HelpHit) => void;
  onOpenFaq?: () => void;
  autoFocus?: boolean;
  className?: string;
}) {
  const listId = useId();
  const hits = useMemo(() => searchHelp(index, query), [index, query]);
  const [active, setActive] = useState(0);
  useEffect(() => setActive(0), [query]);
  const searching = query.trim().length >= 2;

  return (
    <div className={cn('relative', className)}>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          role="combobox"
          aria-label="search help"
          aria-expanded={searching}
          aria-controls={listId}
          aria-activedescendant={searching && hits[active] ? `${listId}-${active}` : undefined}
          autoFocus={autoFocus}
          value={query}
          placeholder="search help…"
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, hits.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
            else if (e.key === 'Enter' && hits[active]) { e.preventDefault(); onChoose(hits[active]); }
            else if (e.key === 'Escape' && query) { e.preventDefault(); e.stopPropagation(); onQueryChange(''); }
          }}
          className="h-11 w-full rounded-xl border border-border/70 bg-background/70 pl-9 pr-3 font-mono text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/60 focus:outline-none focus:ring-2 focus:ring-primary/30 sm:h-10"
        />
      </div>
      {searching && (
        hits.length ? (
          <ul id={listId} role="listbox" aria-label="results" className="mt-3 space-y-1.5">
            {hits.map((hit, i) => (
              <li
                key={`${hit.source}-${hit.sectionId ?? hit.href ?? hit.title}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => onChoose(hit)}
                className={cn(
                  'cursor-pointer rounded-xl border px-3.5 py-2.5 transition-colors',
                  i === active ? 'border-primary/50 bg-primary/5' : 'border-border/60 bg-card/60',
                )}
              >
                <span className="block font-mono text-[10px] uppercase tracking-[0.12em] text-primary">{hit.source}</span>
                <span className="mt-0.5 block text-sm font-medium text-foreground"><Highlighted text={hit.title} query={query} /></span>
                {hit.snippet && <span className="mt-0.5 block truncate text-xs text-muted-foreground"><Highlighted text={hit.snippet} query={query} /></span>}
              </li>
            ))}
          </ul>
        ) : (
          <div id={listId} className="mt-3 rounded-xl border border-border/60 bg-card/60 px-4 py-5 text-center text-sm text-muted-foreground">
            <BibbiReaction mood="searching" size="md" className="mb-3" />
            <div>
            <p className="font-mono text-foreground">// no_results</p>
            <p className="mt-1">
              try other words, look through the{' '}
              <button type="button" onClick={onOpenFaq} className="text-primary underline-offset-2 hover:underline">faq</button>
              , or write to{' '}
              <a href="/support" className="text-primary underline-offset-2 hover:underline">support</a>.
            </p>
          </div>
          </div>
        )
      )}
    </div>
  );
}

/** What matched, marked like a highlighter: purple on light, light orchid with dark text on dark. */
function Highlighted({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlightParts(text, query).map((p, i) => (p.match
        ? <mark key={i} className="rounded-[3px] bg-primary/20 px-px text-foreground dark:bg-primary dark:text-primary-foreground">{p.text}</mark>
        : <span key={i}>{p.text}</span>))}
    </>
  );
}
