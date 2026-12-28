import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { CandidateLink, RoundCandidate } from '@/lib/cascadeExpansion';
import { cn } from '@/lib/utils';

const PILL = 'rounded-full px-2 py-0.5 text-[10.5px] font-mono';
/** One quiet style for every pill: the words say how a paper was found, not the colour. */
const NEUTRAL = 'border border-border bg-muted/40 text-muted-foreground';

/** The pills that say how a paper was found: similar, cites …, cited by … (a title, or a count of yours). */
function linkPills(links: CandidateLink[], seedTitle: (id: string) => string): { key: string; text: string; className: string }[] {
  const of = (how: CandidateLink['how']) => [...new Set(links.filter((l) => l.how === how).map((l) => l.seed_id))];
  const name = (ids: string[]) => (ids.length === 1 ? seedTitle(ids[0]) : `${ids.length} of yours`);
  const pills = [];
  if (of('similar').length) pills.push({ key: 'similar', text: 'similar', className: NEUTRAL });
  if (of('cites').length) pills.push({ key: 'cites', text: `cites ${name(of('cites'))}`, className: NEUTRAL });
  if (of('cited_by').length) pills.push({ key: 'cited_by', text: `cited by ${name(of('cited_by'))}`, className: NEUTRAL });
  return pills;
}

/**
 * One paper found by cascading citation expansion: title, byline, its similarity to the seeds (one
 * score; the TF-IDF match ranks the list but isn't shown),
 * how it was found, where it came from (`origin`), and the add button (disabled when it's already in
 * the vault). Similarity arrives after the cards (the round's last call): a shimmer until then, in a
 * slot of fixed width so nothing moves when the number lands.
 */
export function CascadeCandidateCard({ candidate, similarity, seedTitle, origin, added, adding, onAdd, highlighted }: {
  candidate: RoundCandidate;
  /** 'loading' until the round's similarity call answers; null without a score. */
  similarity: number | null | 'loading';
  seedTitle: (id: string) => string;
  origin: ReactNode;
  added: boolean;
  adding: boolean;
  onAdd: () => void;
  highlighted?: boolean;
}) {
  const { paper } = candidate;
  const authors = paper.authors.length > 3 ? `${paper.authors.slice(0, 3).join(', ')} et al.` : paper.authors.join(', ');
  const inVault = Boolean(candidate.in_vault);
  return (
    <div
      id={`cascade-card-${candidate.key}`}
      data-testid={`cascade-card-${candidate.key}`}
      className={cn(
        'rounded-xl border-2 border-border/60 bg-card/60 p-2.5 transition-colors sm:p-3',
        inVault && 'opacity-60',
        highlighted && 'border-primary ring-2 ring-primary/30',
      )}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-snug [overflow-wrap:anywhere]">{paper.title ?? 'untitled'}</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{[authors, paper.year, paper.venue].filter(Boolean).join(' · ')}</p>
        </div>
        <Button
          size="sm"
          variant={added ? 'glow' : 'outline'}
          className="shrink-0 font-mono text-xs"
          disabled={inVault || added || adding}
          onClick={onAdd}
        >
          {inVault ? 'in vault' : added ? '✓ added' : adding ? 'adding…' : '+ add'}
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span
          data-testid={`cascade-sim-${candidate.key}`}
          data-state={similarity === 'loading' ? 'loading' : 'done'}
          title={similarity === 'loading' ? 'similarity loading' : similarity == null ? 'no similarity data' : 'how close it is to your papers in meaning (specter2 embeddings)'}
          className="inline-flex w-[9rem] items-center gap-1.5 font-mono text-[10.5px] text-muted-foreground"
        >
          {similarity === 'loading'
            ? <Skeleton className="h-1 w-12" />
            : <span aria-hidden="true" className="h-1 w-12 overflow-hidden rounded bg-muted">{similarity != null && <span data-testid="cascade-similarity-bar" className="block h-full bg-primary" style={{ width: `${Math.round(Math.max(0, Math.min(1, similarity)) * 100)}%` }} />}</span>}
          <span>similarity</span>
          {similarity === 'loading'
            ? <Skeleton className="h-3 w-6" />
            : <span className="font-bold text-foreground">{similarity == null ? '—' : Math.max(0, Math.min(1, similarity)).toFixed(2)}</span>}
        </span>
        {inVault && <span className={cn(PILL, NEUTRAL)}>in vault</span>}
        {linkPills(candidate.links, seedTitle).map((p) => <span key={p.key} title={p.text} className={cn(PILL, p.className, 'inline-block max-w-[16rem] truncate align-middle')}>{p.text}</span>)}
        <span className="ml-auto">{origin}</span>
      </div>
    </div>
  );
}

const SKELETON_TITLES = ['w-3/4', 'w-1/2', 'w-2/3', 'w-3/5'];

/** Cards still on their way: the card's frame, title, byline, button and score row, shimmering. */
export function CascadeCardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div data-testid="cascade-skeleton" role="status" aria-busy="true" aria-live="polite" className="space-y-2">
      <span className="sr-only">// finding_papers</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rounded-xl border-2 border-border/60 bg-card/60 p-2.5 sm:p-3">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <Skeleton className={`h-4 ${SKELETON_TITLES[i % SKELETON_TITLES.length]}`} />
              <Skeleton className="mt-1.5 h-3 w-40 max-w-full" />
            </div>
            <Skeleton className="h-8 w-16 shrink-0 rounded-md" />
          </div>
          <div className="mt-2 flex items-center gap-1.5">
            <Skeleton className="h-3 w-8" />
            <Skeleton className="h-1 w-14" />
            <Skeleton className="h-3 w-14" />
            <Skeleton className="h-4 w-20 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
