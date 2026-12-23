import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Proposal, ProposalKind } from '@/lib/bibbi';
import type { VaultAudience } from '@/lib/bibbiVaults';

const KIND_LABELS: Record<ProposalKind, string> = {
  tags: 'tags',
  relation: 'link between papers',
  inbox: 'inbox',
  note: 'research note',
  paper_state: 'star and status',
  sections: 'curated sections',
  visibility: 'who can see this vault',
};

/** How many titles a section shows before "+n more". */
const SECTION_TITLES_SHOWN = 3;

type SectionPlan = { section_id: string | null; name: string; description: string | null; item_ids: string[]; titles: string[]; renamed_from: string | null };

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function SectionsDetails({ payload }: { payload: Record<string, unknown> }) {
  const sections = (Array.isArray(payload.sections) ? payload.sections : []) as SectionPlan[];
  const removed = (Array.isArray(payload.removed) ? payload.removed : []) as { id: string; name: string }[];
  return (
    <>
      <ol className="mt-1 space-y-1.5">
        {sections.map((x, i) => {
          const more = x.item_ids.length - Math.min(x.titles.length, SECTION_TITLES_SHOWN);
          const titles = [...x.titles.slice(0, SECTION_TITLES_SHOWN), ...(more > 0 ? [`+${more} more`] : [])].join(' · ');
          return (
            <li key={x.section_id ?? `new-${i}`} className="rounded-lg border border-border bg-background/60 px-2.5 py-1.5">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-sm font-medium">{x.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{plural(x.item_ids.length, 'paper')}</span>
                {x.renamed_from && <span className="font-mono text-xs text-muted-foreground">renamed from {x.renamed_from}</span>}
              </div>
              {x.description && <p className="text-xs text-muted-foreground">{x.description}</p>}
              {titles && <p className="truncate text-xs">{titles}</p>}
            </li>
          );
        })}
      </ol>
      {removed.length > 0 && <p className="mt-1.5 font-mono text-xs text-destructive">// removes: {removed.map((r) => r.name).join(', ')}</p>}
    </>
  );
}

const after = (text: string, prefix: string) => (text.startsWith(prefix) ? text.slice(prefix.length) : text);

/** The paper a tags or note proposal is about, out of the server's summary ("… on <title>"). */
function tagsPaper(p: Proposal, add: string[], remove: string[]): string {
  const prefix = `tags: ${[...add.map((n) => `+${n}`), ...remove.map((n) => `−${n}`)].join(' ')} on `;
  return p.summary.startsWith(prefix) ? p.summary.slice(prefix.length) : p.summary;
}

/** How many papers a tags proposal covers, and each one: five, then all on request. */
function TaggedPapers({ count, titles }: { count: number; titles: string[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? titles : titles.slice(0, 5);
  const beyond = count - titles.length;
  return (
    <>
      <p className="text-sm">on {count} papers</p>
      <ul aria-label="papers to tag" className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
        {shown.map((title, i) => <li key={`${i}-${title}`}>{title}</li>)}
      </ul>
      {all && beyond > 0 && <p className="pl-5 font-mono text-xs text-muted-foreground">+{beyond} more</p>}
      {!all && count > 5 && (
        <button type="button" onClick={() => setAll(true)} className="mt-0.5 pl-5 font-mono text-xs text-primary hover:underline">show all {count}</button>
      )}
    </>
  );
}

function Details({ proposal: p, members }: { proposal: Proposal; members: boolean }) {
  const seen = members && <p className="mt-0.5 font-mono text-xs text-muted-foreground">// members of this vault will see this</p>;
  if (p.kind === 'tags') {
    const add = strings(p.payload.add);
    const remove = strings(p.payload.remove);
    const ids = strings(p.payload.item_ids);
    return (
      <>
        {ids.length > 1 ? <TaggedPapers count={ids.length} titles={strings(p.payload.titles)} /> : <p className="text-sm">on {tagsPaper(p, add, remove)}</p>}
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {add.map((n) => <span key={`+${n}`} className="rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-xs text-primary">+{n}</span>)}
          {remove.map((n) => <span key={`-${n}`} className="rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground line-through decoration-1">−{n}</span>)}
        </div>
        {seen}
      </>
    );
  }
  if (p.kind === 'note') {
    const text = typeof p.payload.text === 'string' ? p.payload.text : '';
    return (
      <>
        <p className="text-sm">{p.summary.startsWith('note on ') ? `on ${after(p.summary, 'note on ')}` : p.summary}</p>
        <div className="mt-1.5 rounded-lg border border-border bg-background/60 px-3 py-2">
          <p className="font-mono text-xs text-muted-foreground">## bibbi's research notes</p>
          {/* exactly what will be saved, unrendered: an image or link in it shows as text, not hidden */}
          <p className="mt-1 whitespace-pre-wrap break-words font-mono text-xs">{text}</p>
        </div>
        {seen}
      </>
    );
  }
  if (p.kind === 'inbox') {
    return (
      <>
        <p className="break-words text-sm">{after(p.summary, 'inbox: ')}</p>
        <p className="mt-0.5 font-mono text-xs text-muted-foreground">// add to your inbox, to sort into a vault later</p>
      </>
    );
  }
  if (p.kind === 'sections') return <SectionsDetails payload={p.payload} />;
  if (p.kind === 'visibility') {
    const to = String(p.payload.visibility ?? '');
    const from = String(p.payload.from ?? '');
    return (
      <>
        <p className="text-sm">{p.summary}</p>
        <p className="mt-0.5 font-mono text-xs text-muted-foreground">{from} → {to}</p>
        {to === 'public' && <p className="mt-0.5 font-mono text-xs text-destructive">// anyone will be able to find and read this vault in the codex</p>}
      </>
    );
  }
  if (p.kind === 'relation') return <><p className="text-sm">{after(p.summary, 'relation: ')}</p>{seen}</>;
  return (
    <>
      <p className="text-sm">{p.summary}</p>
      {members && <p className="mt-0.5 font-mono text-xs text-muted-foreground">// changes it for everyone in this vault</p>}
    </>
  );
}

/**
 * One change bibbi suggested (refhub-io/refhub.io#447). Nothing happens until the user approves;
 * then the card shows how it went.
 */
export function ProposalCard({ proposal, vault, busy = false, onApprove, onReject }: {
  proposal: Proposal;
  /** The vault it changes; null when it isn't among the user's vaults (then treated as shared). */
  vault?: VaultAudience | null;
  busy?: boolean;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
}) {
  const p = proposal;
  const where = !p.vault_id || vault === undefined ? '' : ` · in ${vault?.name ?? 'a vault not in your list'}`;
  const members = Boolean(p.vault_id) && (vault === null || Boolean(vault?.members));
  return (
    <div data-testid="proposal-card" role="group" aria-label={`suggestion: ${p.summary}`} className="rounded-xl border border-border bg-card/60 px-3 py-2.5">
      <p className="mb-1 font-mono text-xs text-primary">// bibbi suggests · {KIND_LABELS[p.kind]}{where}</p>
      <Details proposal={p} members={members} />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {p.status === 'pending' ? (
          <>
            <Button type="button" size="sm" className="h-7 gap-1 px-2.5 font-mono text-xs" disabled={busy} onClick={() => onApprove(p.id)}>
              <Check aria-hidden="true" className="size-3.5" />approve
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 gap-1 px-2.5 font-mono text-xs" disabled={busy} onClick={() => onReject(p.id)}>
              <X aria-hidden="true" className="size-3.5" />reject
            </Button>
          </>
        ) : (
          <p className={`font-mono text-xs ${p.status === 'failed' ? 'text-destructive' : p.status === 'approved' ? 'text-primary' : 'text-muted-foreground'}`}>
            {p.status === 'failed' ? `// failed: ${p.error ?? 'something went wrong'}` : `// ${p.status}`}
          </p>
        )}
      </div>
    </div>
  );
}
