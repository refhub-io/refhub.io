import { useEffect, useRef, useState } from 'react';
import { useHref } from 'react-router-dom';
import { ExternalLink, FileText } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { HierarchicalTagBadge } from '@/components/tags/HierarchicalTagBadge';
import { usePaperTags } from '@/hooks/usePaperTags';
import { getValidHttpUrl } from '@/lib/safeUrl';
import type { IndexedPaper, PaperIndex } from './paperIndex';

/** How long the pointer rests before the card opens, and how long it may be away before it closes. */
const OPEN_DELAY_MS = 200;
const CLOSE_DELAY_MS = 250;

/** Open on hover (with a short delay, and kept open while the pointer is on the card) or on click. */
function useHoverOpen() {
  const [open, setOpen] = useState(false);
  // Opened by hover: the card doesn't take focus. By click or keyboard: it does, so its links are reachable.
  const byHover = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } };
  useEffect(() => clear, []);
  const later = (value: boolean, ms: number) => { clear(); timer.current = setTimeout(() => setOpen(value), ms); };
  return {
    open,
    setOpen: (value: boolean) => { clear(); byHover.current = false; setOpen(value); },
    hover: {
      onPointerEnter: () => { if (!open) byHover.current = true; later(true, OPEN_DELAY_MS); },
      onPointerLeave: () => later(false, CLOSE_DELAY_MS),
    },
    onOpenAutoFocus: (event: Event) => { if (byHover.current) event.preventDefault(); },
  };
}

const CHIP = 'mx-0.5 inline-flex max-w-full items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 align-baseline text-xs font-medium text-primary no-underline hover:bg-primary/20';
/** The chip on a primary-coloured background (your own message): light, so it stays readable. */
const CHIP_ON_PRIMARY = 'mx-0.5 inline-flex max-w-full items-center gap-1 rounded-md border border-primary-foreground/40 bg-primary-foreground/15 px-1.5 py-0.5 align-baseline text-xs font-medium text-primary-foreground no-underline hover:bg-primary-foreground/25';

function OpenPaper({ vaultId, itemId }: { vaultId: string; itemId: string }) {
  const href = useHref(`/vault/${encodeURIComponent(vaultId)}?paper=${encodeURIComponent(itemId)}`);
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex h-7 items-center gap-1 rounded-md bg-primary px-2.5 font-mono text-xs text-primary-foreground hover:bg-primary/90">
      <ExternalLink aria-hidden="true" className="size-3.5" />open paper
    </a>
  );
}

function PaperDetails({ itemId, paper }: { itemId: string; paper: IndexedPaper }) {
  const meta = [paper.year, paper.venue].filter(Boolean).join(' · ');
  const doiUrl = paper.doi ? getValidHttpUrl(`https://doi.org/${paper.doi}`) : null;
  // The card's content mounts when it opens, so the tags load then.
  const tags = usePaperTags(itemId, Boolean(paper.vaultId));
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-semibold leading-snug">{paper.title}</p>
      {paper.authors.length > 0 && <p className="text-xs text-muted-foreground">{paper.authors.join(', ')}</p>}
      {meta && <p className="font-mono text-xs text-muted-foreground">{meta}</p>}
      {tags && tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tags.map((tag) => <HierarchicalTagBadge key={tag.id} tag={tag} allTags={tags} size="sm" showHierarchy={false} />)}
        </div>
      )}
      {paper.abstract && <p className="line-clamp-6 text-xs leading-5">{paper.abstract}</p>}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {paper.vaultId && <OpenPaper vaultId={paper.vaultId} itemId={itemId} />}
        {doiUrl && <a href={doiUrl} target="_blank" rel="noopener noreferrer" className="font-mono text-xs text-primary underline-offset-2 hover:underline">{paper.doi}</a>}
      </div>
    </div>
  );
}

/** A paper bibbi cited: a chip that opens a card with its details and a link to open it in a new tab. */
export function PaperCitation({ itemId, where, papers, onPrimary = false }: { itemId: string; where?: string; papers: PaperIndex; onPrimary?: boolean }) {
  const paper = papers.get(itemId);
  if (!paper) return <span className={`font-mono text-xs ${onPrimary ? 'text-primary-foreground/80' : 'text-muted-foreground'}`} title="bibbi cited a paper that isn't in what it read">[paper not in your vaults]</span>;
  return <CitationCard itemId={itemId} where={where} paper={paper} onPrimary={onPrimary} />;
}

function CitationCard({ itemId, where, paper, onPrimary }: { itemId: string; where?: string; paper: IndexedPaper; onPrimary: boolean }) {
  const { open, setOpen, hover, onOpenAutoFocus } = useHoverOpen();
  const label = `${paper.title}${where ? ` (${where})` : ''}`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={onPrimary ? CHIP_ON_PRIMARY : CHIP} {...hover}><FileText aria-hidden="true" className="size-3 shrink-0" /><span className="truncate">{label}</span></button>
      </PopoverTrigger>
      <PopoverContent role="dialog" aria-label={paper.title} className="w-80 max-w-[calc(100vw-2rem)]" {...hover} onOpenAutoFocus={onOpenAutoFocus}>
        <PaperDetails itemId={itemId} paper={paper} />
      </PopoverContent>
    </Popover>
  );
}
