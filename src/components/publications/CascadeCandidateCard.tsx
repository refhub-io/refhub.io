import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import type { CandidateLink, RoundCandidate } from '@/lib/cascadeExpansion';
import { cn } from '@/lib/utils';

const PILL = 'rounded-full px-2 py-0.5 text-[10.5px] font-mono';

/** The pills that say how a paper was found: similar, cites …, cited by … (a title, or a count of yours). */
function linkPills(links: CandidateLink[], seedTitle: (id: string) => string): { key: string; text: string; className: string }[] {
  const of = (how: CandidateLink['how']) => [...new Set(links.filter((l) => l.how === how).map((l) => l.seed_id))];
  const name = (ids: string[]) => (ids.length === 1 ? seedTitle(ids[0]) : `${ids.length} of yours`);
  const pills = [];
  if (of('similar').length) pills.push({ key: 'similar', text: 'similar', className: 'bg-violet-500/15 text-violet-700 dark:text-violet-300' });
  if (of('cites').length) pills.push({ key: 'cites', text: `cites ${name(of('cites'))}`, className: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300' });
  if (of('cited_by').length) pills.push({ key: 'cited_by', text: `cited by ${name(of('cited_by'))}`, className: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' });
  return pills;
}

/**
 * One paper found by cascading citation expansion: title, byline, its TF-IDF match against the vault,
 * how it was found, where it came from (`origin`), and the add button (disabled when it's already in
 * the vault).
 */
export function CascadeCandidateCard({ candidate, seedTitle, origin, added, adding, onAdd, highlighted }: {
  candidate: RoundCandidate;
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
  const match = Math.max(0, Math.min(1, candidate.match));
  return (
    <div
      id={`cascade-card-${candidate.key}`}
      data-testid={`cascade-card-${candidate.key}`}
      className={cn(
        'rounded-xl border-2 border-border/60 bg-card/60 p-3 transition-colors',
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
        <span className="font-mono text-xs font-bold text-primary" title="how well it matches the vault's words (tf-idf)">{match.toFixed(2)}</span>
        <span aria-hidden="true" className="h-1 w-14 overflow-hidden rounded bg-muted"><span className="block h-full bg-primary" style={{ width: `${Math.round(match * 100)}%` }} /></span>
        {inVault && <span className={cn(PILL, 'bg-muted text-foreground')}>in vault</span>}
        {linkPills(candidate.links, seedTitle).map((p) => <span key={p.key} className={cn(PILL, p.className)}>{p.text}</span>)}
        <span className="ml-auto">{origin}</span>
      </div>
    </div>
  );
}
