import type { Publication } from '@/types/database';
import { cn } from '@/lib/utils';
import type { Side } from '@/lib/dupeMerge';
import { TINT } from '@/lib/mergeTint';
import { PaperLetter } from './PaperLetter';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const added = (iso: string | null | undefined) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : `added ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A paper's lines on its card, in order; a missing value shows as "—" so the two cards line up. */
function lines(p: Publication, tagCount?: (id: string) => number, vaultCount?: (id: string) => number) {
  const authors = (p.authors ?? []).join(', ');
  const carries = [
    tagCount ? plural(tagCount(p.id), 'tag') : null,
    p.notes?.trim() ? 'notes' : null,
    p.pdf_url ? 'pdf' : null,
    p.important ? 'starred' : null,
    p.reading_state ?? null,
  ].filter(Boolean).join(' · ');
  return [
    { key: 'byline', text: [authors || '—', p.year ?? '—'].join(' · ') },
    { key: 'venue', text: p.journal || p.booktitle || p.publisher || '—' },
    { key: 'doi', text: p.doi ? `doi ${p.doi}` : 'no doi' },
    { key: 'added', text: added(p.created_at) ?? '—' },
    { key: 'carries', text: carries || '—' },
    ...(vaultCount ? [{ key: 'vaults', text: `in ${plural(vaultCount(p.id), 'vault')}` }] : []),
  ];
}

/**
 * Choosing which of two duplicates to keep: each paper as a card with enough to tell them apart
 * (authors, year, venue, doi, when it was added, what it carries: tags, notes, pdf, star, reading
 * state; in all_papers how many vaults it's in), lines that differ marked. The chosen card is the
 * survivor; the field picks below it reconcile the details that differ.
 */
export function MergeCandidateCards({ left, right, survivor, onChoose, tagCount, vaultCount, disabled }: {
  left: Publication;
  right: Publication;
  survivor: Side;
  onChoose: (side: Side) => void;
  tagCount?: (id: string) => number;
  vaultCount?: (id: string) => number;
  disabled?: boolean;
}) {
  const l = lines(left, tagCount, vaultCount);
  const r = lines(right, tagCount, vaultCount);
  const titleDiffers = left.title !== right.title;
  return (
    <div role="radiogroup" aria-label="paper to keep" className="grid gap-2 sm:grid-cols-2">
      {(['left', 'right'] as Side[]).map((side) => {
        const p = side === 'left' ? left : right;
        const mine = side === 'left' ? l : r;
        const theirs = side === 'left' ? r : l;
        const chosen = survivor === side;
        return (
          <button
            key={side}
            type="button"
            role="radio"
            aria-checked={chosen}
            aria-label={`keep: ${p.title}`}
            disabled={disabled}
            onClick={() => onChoose(side)}
            // green: the paper kept; orange: the one merged into it
            className={cn(
              'min-w-0 rounded-xl border-2 p-3 text-left text-xs transition-colors',
              chosen ? TINT.keep : cn(TINT.merge, 'hover:border-neon-green/50'),
            )}
          >
            <span className="mb-1.5 flex items-center gap-2">
              <PaperLetter side={side} role={chosen ? 'keep' : 'merge'} />
              <span data-role-label className={cn('font-mono text-[11px] uppercase tracking-[0.12em]', chosen ? 'text-neon-green' : 'text-neon-orange')}>{chosen ? 'keep' : 'merge away'}</span>
            </span>
            <span data-differs={String(titleDiffers)} className={cn('block font-semibold text-sm leading-snug [overflow-wrap:anywhere]', titleDiffers && 'text-foreground')}>{p.title}</span>
            {mine.map((line, i) => {
              const differs = line.text !== theirs[i]?.text;
              // a row empty on both cards says nothing: left out
              if (!differs && line.text === '—') return null;
              return (
                <span
                  key={line.key}
                  data-line={line.key}
                  data-differs={String(differs)}
                  className={cn('mt-0.5 block truncate', differs ? "font-medium text-foreground before:mr-1 before:text-primary before:content-['•']" : 'text-muted-foreground')}
                  title={line.text}
                >
                  {line.text}
                </span>
              );
            })}
          </button>
        );
      })}
    </div>
  );
}
