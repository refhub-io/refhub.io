import { useEffect, useRef, useState } from 'react';
import { doiHref, inboxItemDoi } from '@/lib/inboxContext';
import { cn } from '@/lib/utils';
import type { InboxItem } from '@/types/database';

/**
 * What a paper is, before it's filed (#551): its DOI on doi.org and its abstract, two lines until
 * opened. An item with a DOI but no abstract can fetch one (once): opening it does too.
 */
export function InboxItemContext({ item, open, onToggle, onFetch, className, variant = 'card' }: {
  item: InboxItem;
  open: boolean;
  onToggle: () => void;
  /** Looks the DOI up and saves the abstract into the item; resolves to it, or null without one. */
  onFetch: () => Promise<string | null>;
  className?: string;
  /** A list row shows the toggle only; the row below it shows the abstract when open. */
  variant?: 'card' | 'row';
}) {
  const doi = inboxItemDoi(item);
  const href = doiHref(doi);
  const abstract = item.parsed_fields.abstract?.trim() || null;
  const [lookup, setLookup] = useState<'idle' | 'fetching' | 'none' | 'failed'>('idle');
  const tried = useRef(false);

  const fetchAbstract = async () => {
    tried.current = true;
    setLookup('fetching');
    try {
      setLookup((await onFetch()) ? 'idle' : 'none');
    } catch {
      setLookup('failed');
    }
  };

  // Opening an item that has a DOI but no abstract yet (the e shortcut) fetches it.
  useEffect(() => {
    if (open && !abstract && doi && !tried.current) void fetchAbstract();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when opened
  }, [open]);

  const quiet = 'font-mono text-[11px] text-muted-foreground';
  return (
    <div className={cn('flex flex-col items-start gap-1', className)}>
      {href && (
        <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 font-mono text-xs text-primary hover:underline">
          <span className="truncate">doi: {doi}</span>
          <span aria-hidden="true">↗</span>
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      )}
      {abstract ? (
        <>
          {variant === 'card' && (
            <p data-testid={`inbox-abstract-${item.id}`} className={cn('text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]', !open && 'line-clamp-2')}>
              {abstract}
            </p>
          )}
          <button type="button" aria-expanded={open} onClick={onToggle} className={cn(quiet, 'hover:text-foreground')}>
            {open ? 'hide ▴' : 'show abstract ▾'}
          </button>
        </>
      ) : doi && lookup !== 'none' ? (
        <div className="flex items-center gap-2">
          {lookup === 'failed' && <span className={quiet}>// the lookup failed</span>}
          <button type="button" disabled={lookup === 'fetching'} onClick={() => void fetchAbstract()} className={cn(quiet, 'underline-offset-2 hover:text-foreground hover:underline disabled:no-underline disabled:opacity-70')}>
            {lookup === 'fetching' ? 'fetching abstract…' : lookup === 'failed' ? 'try again' : 'fetch abstract'}
          </button>
        </div>
      ) : (
        <p className={cn(quiet, 'opacity-70')}>{lookup === 'none' ? '// no abstract found' : '// no abstract'}</p>
      )}
    </div>
  );
}
