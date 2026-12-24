import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, GitFork } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { SpinnerLoader } from '@/components/ui/loading';
import { FieldDiffRow } from '@/components/publications/FieldDiffRow';
import {
  applyForkSync, computeForkSyncReview, loadForkSyncSnapshot,
  type ForkSyncDecisions, type ForkSyncResult, type ForkSyncReview,
} from '@/lib/forkSync';

type Phase = 'loading' | 'review' | 'applying' | 'done' | 'empty' | 'unavailable';
type Section = 'changed' | 'added' | 'removed' | 'relations';
const PAGE = 50;

const fieldKey = (paper: string, field: string) => `f:${paper}:${field}`;
const tagKey = (paper: string, op: string, path: string) => `t:${paper}:${op}:${path}`;
const addedKey = (canon: string) => `a:${canon}`;
const removedKey = (paper: string) => `r:${paper}`;
const relationKey = (from: string, to: string) => `l:${from}:${to}`;
const LABELS: Record<string, string> = { journal: 'venue', publication_type: 'type', bibtex_key: 'bibtex key', pdf_url: 'pdf link' };

/** Every item's key in a section, ticked by default or not. */
function keysOf(review: ForkSyncReview, section: Section): { key: string; ticked: boolean }[] {
  switch (section) {
    case 'changed':
      return review.changed.flatMap((p) => [
        ...p.fields.map((f) => ({ key: fieldKey(p.forkPaperId, f.field), ticked: !f.bothChanged && !f.uncertain })),
        ...p.tags.added.map((path) => ({ key: tagKey(p.forkPaperId, 'add', path), ticked: true })),
        ...p.tags.removed.map((path) => ({ key: tagKey(p.forkPaperId, 'remove', path), ticked: true })),
      ]);
    case 'added': return review.added.map((p) => ({ key: addedKey(p.canon), ticked: true }));
    case 'removed': return review.removed.map((p) => ({ key: removedKey(p.forkPaperId), ticked: false }));
    case 'relations': return review.relations.map((r) => ({ key: relationKey(r.fromCanon, r.toCanon), ticked: r.op !== 'remove' && !r.yoursChanged }));
  }
}
const SECTIONS: Section[] = ['changed', 'added', 'removed', 'relations'];

function decisionsOf(review: ForkSyncReview, ticked: Set<string>): ForkSyncDecisions {
  return {
    fields: review.changed.flatMap((p) => p.fields.map((f) => ({ vault_publication_id: p.forkPaperId, field: f.field, accept: ticked.has(fieldKey(p.forkPaperId, f.field)), seen: f.seen }))),
    tags: review.changed.flatMap((p) => [
      ...p.tags.added.map((path) => ({ vault_publication_id: p.forkPaperId, path, op: 'add' as const, accept: ticked.has(tagKey(p.forkPaperId, 'add', path)) })),
      ...p.tags.removed.map((path) => ({ vault_publication_id: p.forkPaperId, path, op: 'remove' as const, accept: ticked.has(tagKey(p.forkPaperId, 'remove', path)) })),
    ]),
    papers_added: review.added.map((p) => ({ canon: p.canon, accept: ticked.has(addedKey(p.canon)) })),
    papers_removed: review.removed.map((p) => ({ vault_publication_id: p.forkPaperId, accept: ticked.has(removedKey(p.forkPaperId)) })),
    relations: review.relations.map((r) => ({ from_canon: r.fromCanon, to_canon: r.toCanon, type: r.type, op: r.op, accept: ticked.has(relationKey(r.fromCanon, r.toCanon)) })),
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function summary(result: ForkSyncResult): string {
  const a = result.applied;
  const parts = [
    a.fields && plural(a.fields, 'field'),
    a.tags && plural(a.tags, 'tag'),
    a.papers_added && `${plural(a.papers_added, 'paper')} added`,
    a.papers_removed && `${plural(a.papers_removed, 'paper')} removed`,
    a.relations && plural(a.relations, 'link'),
    result.rejected && `${result.rejected} rejected`,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'nothing applied';
}

/** A checkbox row for an item that isn't a field change. */
function ItemRow({ itemKey, label, checked, onToggle, children }: { itemKey: string; label: string; checked: boolean; onToggle: (key: string) => void; children: ReactNode }) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-all ${checked ? 'border-border bg-muted/30' : 'border-border/30 bg-muted/5 opacity-60'}`}>
      <Checkbox checked={checked} onCheckedChange={() => onToggle(itemKey)} aria-label={label} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1 text-sm">{children}</div>
    </label>
  );
}

/**
 * Sync a fork from its original (#297): what the original changed since the last sync, to accept
 * or reject item by item. Rejecting counts too: it's remembered, so it isn't asked again until the
 * original changes that item again.
 */
export function ForkSyncDialog({ open, onOpenChange, forkVaultId, originalVaultId, originalLabel, onApplied }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  forkVaultId: string;
  originalVaultId: string;
  originalLabel: string;
  onApplied: () => void;
}) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [review, setReview] = useState<ForkSyncReview | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [shown, setShown] = useState<Record<Section, number>>({ changed: PAGE, added: PAGE, removed: PAGE, relations: PAGE });
  const [result, setResult] = useState<ForkSyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let current = true;
    setPhase('loading');
    setError(null);
    setResult(null);
    loadForkSyncSnapshot(forkVaultId, originalVaultId)
      .then((snapshot) => {
        if (!current) return;
        const next = computeForkSyncReview(snapshot);
        setReview(next);
        setTicked(new Set(SECTIONS.flatMap((s) => keysOf(next, s).filter((k) => k.ticked).map((k) => k.key))));
        setShown({ changed: PAGE, added: PAGE, removed: PAGE, relations: PAGE });
        setPhase(next.total ? 'review' : 'empty');
      })
      .catch(() => { if (current) setPhase('unavailable'); });
    return () => { current = false; };
  }, [open, forkVaultId, originalVaultId]);

  const toggle = useCallback((key: string) => {
    setTicked((prev) => { const next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  }, []);
  const setSection = (section: Section, on: boolean) => {
    if (!review) return;
    setTicked((prev) => { const next = new Set(prev); for (const { key } of keysOf(review, section)) { if (on) next.add(key); else next.delete(key); } return next; });
  };

  const counts = useMemo(() => {
    const all = review ? SECTIONS.flatMap((s) => keysOf(review, s)) : [];
    const accept = all.filter((k) => ticked.has(k.key)).length;
    return { accept, reject: all.length - accept };
  }, [review, ticked]);

  const apply = async () => {
    if (!review) return;
    setPhase('applying');
    setError(null);
    try {
      setResult(await applyForkSync(forkVaultId, decisionsOf(review, ticked)));
      setPhase('done');
      onApplied();
    } catch (caught) {
      setError((caught as Error).message);
      setPhase('review');
    }
  };

  const heading = (section: Section, title: string, n: number) => (
    <div className="mb-2 mt-4 flex items-center gap-2 first:mt-0">
      <h3 className="font-mono text-xs font-semibold text-foreground">{`// ${title}`}</h3>
      <span className="font-mono text-[11px] text-muted-foreground">{n}</span>
      <span className="ml-auto flex gap-1">
        <Button variant="ghost" size="sm" className="h-6 px-2 font-mono text-[11px]" aria-label={`all in ${title}`} onClick={() => setSection(section, true)}>all</Button>
        <Button variant="ghost" size="sm" className="h-6 px-2 font-mono text-[11px]" aria-label={`none in ${title}`} onClick={() => setSection(section, false)}>none</Button>
      </span>
    </div>
  );
  const more = (section: Section, total: number) => total > shown[section] && (
    <Button variant="ghost" size="sm" className="mt-1 font-mono text-xs" onClick={() => setShown((s) => ({ ...s, [section]: s[section] + PAGE }))}>
      show {Math.min(PAGE, total - shown[section])} more
    </Button>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-[95vw] max-w-3xl flex-col border-2 bg-card/95 backdrop-blur-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-mono text-lg">
            <GitFork className="size-4" aria-hidden="true" />
            {`// sync from ${originalLabel}`}
          </DialogTitle>
          <DialogDescription className="font-mono text-xs">
            {review && phase !== 'loading'
              ? `${plural(review.changed.length, 'paper')} changed · ${review.added.length} new · ${review.removed.length} removed · ${plural(review.relations.length, 'link')}`
              : 'what the original changed since your last sync. only your fork is ever changed.'}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {phase === 'loading' && <div className="flex justify-center py-10"><SpinnerLoader /></div>}
          {phase === 'empty' && <p className="py-8 text-center font-mono text-sm text-muted-foreground">// nothing new since your last sync</p>}
          {phase === 'unavailable' && <p className="py-8 text-center font-mono text-sm text-muted-foreground">// the original isn&apos;t available any more</p>}
          {phase === 'done' && result && (
            <div className="space-y-2 py-6 text-center font-mono text-sm">
              <p>{`// applied: ${summary(result)}`}</p>
              {result.stale > 0 && <p className="text-muted-foreground">{`// ${result.stale} change${result.stale === 1 ? ' was' : 's were'} out of date and were skipped; run sync again`}</p>}
            </div>
          )}
          {(phase === 'review' || phase === 'applying') && review && (
            <div>
              {review.changed.length > 0 && (
                <section>
                  {heading('changed', 'changed', review.changed.length)}
                  <div className="space-y-3">
                    {review.changed.slice(0, shown.changed).map((paper) => (
                      <div key={paper.forkPaperId} className="space-y-2">
                        <p className="truncate text-sm font-medium">{paper.title}</p>
                        {paper.fields.map((f) => (
                          <FieldDiffRow key={f.field} compositeKey={fieldKey(paper.forkPaperId, f.field)} label={LABELS[f.field] ?? f.field}
                            current={f.yours} incoming={f.original} currentLabel="yours" incomingLabel="original"
                            note={f.bothChanged ? 'you changed this too' : f.uncertain ? "first sync: this may be your own edit, so it's unticked" : undefined}
                            checked={ticked.has(fieldKey(paper.forkPaperId, f.field))} onToggle={toggle} />
                        ))}
                        {[...paper.tags.added.map((p) => ['add', p] as const), ...paper.tags.removed.map((p) => ['remove', p] as const)].map(([op, path]) => (
                          <ItemRow key={`${op}${path}`} itemKey={tagKey(paper.forkPaperId, op, path)} label={`${op === 'add' ? 'add' : 'remove'} tag ${path}`}
                            checked={ticked.has(tagKey(paper.forkPaperId, op, path))} onToggle={toggle}>
                            <span className="font-mono text-xs">tag </span>
                            <span className={op === 'add' ? 'text-primary' : 'text-muted-foreground line-through'}>{op === 'add' ? '+ ' : '− '}{path}</span>
                          </ItemRow>
                        ))}
                      </div>
                    ))}
                    {more('changed', review.changed.length)}
                  </div>
                </section>
              )}
              {review.added.length > 0 && (
                <section>
                  {heading('added', 'new in original', review.added.length)}
                  <div className="space-y-2">
                    {review.added.slice(0, shown.added).map((p) => (
                      <ItemRow key={p.canon} itemKey={addedKey(p.canon)} label={`add ${p.title} to your fork`} checked={ticked.has(addedKey(p.canon))} onToggle={toggle}>
                        <p className="truncate font-medium">{p.title}{p.year ? ` (${p.year})` : ''}</p>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">
                          {[p.authors.slice(0, 3).join(', '), p.tags.length ? plural(p.tags.length, 'tag') : null, p.relations ? plural(p.relations, 'link') : null].filter(Boolean).join(' · ')}
                        </p>
                      </ItemRow>
                    ))}
                    {more('added', review.added.length)}
                  </div>
                </section>
              )}
              {review.removed.length > 0 && (
                <section>
                  {heading('removed', 'removed from original', review.removed.length)}
                  <div className="space-y-2">
                    {review.removed.slice(0, shown.removed).map((p) => (
                      <ItemRow key={p.forkPaperId} itemKey={removedKey(p.forkPaperId)} label={`remove ${p.title} from your fork`} checked={ticked.has(removedKey(p.forkPaperId))} onToggle={toggle}>
                        <p className="truncate font-medium">{p.title}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">tick to remove it from your fork; unticked, it stays as your own</p>
                      </ItemRow>
                    ))}
                    {more('removed', review.removed.length)}
                  </div>
                </section>
              )}
              {review.relations.length > 0 && (
                <section>
                  {heading('relations', 'relationships', review.relations.length)}
                  <div className="space-y-2">
                    {review.relations.slice(0, shown.relations).map((r) => (
                      <ItemRow key={relationKey(r.fromCanon, r.toCanon)} itemKey={relationKey(r.fromCanon, r.toCanon)}
                        label={`${r.op} link ${r.fromTitle} ${r.type} ${r.toTitle}`} checked={ticked.has(relationKey(r.fromCanon, r.toCanon))} onToggle={toggle}>
                        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className="max-w-[14rem] truncate">{r.fromTitle}</span>
                          <span className={`font-mono text-xs ${r.op === 'remove' ? 'text-muted-foreground line-through' : 'text-primary'}`}>
                            {r.op === 'retype' ? `${r.previousType} → ${r.type}` : r.type}
                          </span>
                          <ArrowRight className="size-3 text-muted-foreground" aria-hidden="true" />
                          <span className="max-w-[14rem] truncate">{r.toTitle}</span>
                          {r.op === 'remove' && <span className="font-mono text-[11px] text-muted-foreground">(removed in original)</span>}
                          {r.yoursChanged && r.op !== 'remove' && <span className="font-mono text-[11px] text-muted-foreground">(you changed this link)</span>}
                        </span>
                      </ItemRow>
                    ))}
                    {more('relations', review.relations.length)}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>

        {error && <p role="alert" className="font-mono text-xs text-destructive">{`// couldn't apply: ${error}`}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button variant="outline" className="font-mono" onClick={() => onOpenChange(false)}>{phase === 'done' ? 'close' : 'cancel'}</Button>
          {(phase === 'review' || phase === 'applying') && (
            <Button className="font-mono" disabled={phase === 'applying'} onClick={() => void apply()}>
              {phase === 'applying' ? 'applying...' : `apply ${counts.accept} · reject ${counts.reject}`}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
