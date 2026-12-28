import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DEFAULT_MAX_SEEDS, defaultSeeds, matchCorpus, mergeCandidates, rankCandidates, requestExpand,
  type Candidate, type ExpandSource, type RoundCandidate,
} from '@/lib/cascadeExpansion';
import { cn } from '@/lib/utils';
import { CascadeCandidateCard } from './CascadeCandidateCard';
import { CascadeSeedPicker } from './CascadeSeedPicker';

/** Full screen on phones, a large window from sm up (like the other full views). */
export const EXPAND_DIALOG_FRAME = 'dialog-mobile max-w-[100vw] p-0 border-2 bg-card/95 backdrop-blur-xl overflow-hidden flex flex-col gap-0 min-h-0 sm:rounded-2xl sm:h-auto sm:w-[95vw] sm:max-w-3xl sm:max-h-[90vh]';

const SOURCES: ExpandSource[] = ['similar', 'references', 'citing'];
const SOURCE_LABEL: Record<ExpandSource, string> = { similar: 'similar', references: 'references', citing: 'citing' };
type Filter = 'all' | 'new' | 'similar' | 'cites' | 'cited_by';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'all' }, { value: 'new', label: 'new only' }, { value: 'similar', label: 'similar' },
  { value: 'cites', label: 'cites' }, { value: 'cited_by', label: 'cited by' },
];
type Sort = 'best' | 'year' | 'citations';
type SourceState = { state: 'loading' | 'done' | 'error'; error?: string };
interface Round { body: { seeds?: string[]; topic?: string }; sources: Partial<Record<ExpandSource, SourceState>>; lists: Partial<Record<ExpandSource, Candidate[]>> }

export interface CascadeVaultPaper { id: string; title: string | null; abstract?: string | null; year?: number | null; created_at?: string | null }
export interface AddPaperData { title: string | null; authors: string[]; year: number | null; doi: string | null; url: string | null; abstract: string | null; journal: string | null; publication_type: string }

/**
 * Cascading citation expansion (replaces the augment dialog). Round 1 runs on open from the vault's
 * papers (up to the cap; an empty vault starts with a topic search); round 2 runs on request from
 * the papers added in round 1. Each round asks the API for its three sources in parallel, so cards
 * arrive as each answers.
 */
export function CascadeExpansionDialog({ open, onOpenChange, vaultId, vaultName, vaultPapers, seedPapers: seedPapersProp, relations, initialSelection, onAddPaper }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vaultId: string;
  vaultName: string;
  vaultPapers: CascadeVaultPaper[];
  /** The papers seeds are picked from: the vault's (default), or a smart collection's. */
  seedPapers?: CascadeVaultPaper[];
  relations: { publication_id: string; related_publication_id: string }[];
  initialSelection: string[];
  onAddPaper: (paper: AddPaperData, links: { cites: string[]; citedBy: string[] }) => Promise<{ id: string }>;
}) {
  const seedPapers = seedPapersProp ?? vaultPapers;
  const [maxSeeds, setMaxSeeds] = useState(DEFAULT_MAX_SEEDS);
  const [seeds, setSeeds] = useState<string[]>(() => defaultSeeds(seedPapers, relations, initialSelection, DEFAULT_MAX_SEEDS));
  const [pickingSeeds, setPickingSeeds] = useState(false);
  const [rounds, setRounds] = useState<{ 1?: Round; 2?: Round }>({});
  const [tab, setTab] = useState<1 | 2>(1);
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('best');
  const [topic, setTopic] = useState('');
  const [added, setAdded] = useState<Map<string, { id: string; title: string | null; round: 1 | 2 }>>(new Map());
  const [adding, setAdding] = useState<Set<string>>(new Set());
  const [addError, setAddError] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  const titleOf = useCallback((id: string) => {
    const v = vaultPapers.find((p) => p.id === id) ?? seedPapers.find((p) => p.id === id);
    if (v) return v.title ?? 'untitled';
    for (const a of added.values()) if (a.id === id) return a.title ?? 'untitled';
    return 'a paper';
  }, [vaultPapers, seedPapers, added]);

  const ask = useCallback((round: 1 | 2, source: ExpandSource, body: Round['body']) => {
    const signal = controller.current?.signal;
    setRounds((prev) => ({ ...prev, [round]: { ...prev[round]!, sources: { ...prev[round]!.sources, [source]: { state: 'loading' } } } }));
    requestExpand(vaultId, { source, ...body }, signal).then((res) => {
      if (signal?.aborted) return;
      setMaxSeeds(res.meta?.max_seeds ?? DEFAULT_MAX_SEEDS);
      setRounds((prev) => ({ ...prev, [round]: { ...prev[round]!, lists: { ...prev[round]!.lists, [source]: res.candidates }, sources: { ...prev[round]!.sources, [source]: { state: 'done' } } } }));
    }, (error: Error) => {
      if (signal?.aborted) return;
      setRounds((prev) => ({ ...prev, [round]: { ...prev[round]!, sources: { ...prev[round]!.sources, [source]: { state: 'error', error: error.message } } } }));
    });
  }, [vaultId]);

  const startRound = useCallback((round: 1 | 2, body: Round['body']) => {
    controller.current?.abort();
    controller.current = new AbortController();
    setRounds((prev) => ({ ...(round === 1 ? {} : prev), [round]: { body, sources: {}, lists: {} } }));
    setTab(round);
    for (const source of body.topic ? (['similar'] as ExpandSource[]) : SOURCES) ask(round, source, body);
  }, [ask]);

  // Round 1 on open (a vault with papers); closing stops whatever is still on its way.
  useEffect(() => {
    if (!open) { controller.current?.abort(); return; }
    if (!rounds[1] && seedPapers.length > 0) startRound(1, { seeds });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [open]);
  useEffect(() => () => controller.current?.abort(), []);

  const corpus = useMemo(() => matchCorpus(vaultPapers, seeds), [vaultPapers, seeds]);
  const ranked = useMemo(() => {
    const r = rounds[tab];
    return r ? rankCandidates(mergeCandidates(Object.values(r.lists) as Candidate[][]), corpus, tab) : [];
  }, [rounds, tab, corpus]);
  const shown = useMemo(() => {
    const kept = ranked.filter((c) => filter === 'all' || (filter === 'new' ? !c.in_vault : c.links.some((l) => l.how === filter)));
    if (sort === 'year') return [...kept].sort((a, b) => (b.paper.year ?? 0) - (a.paper.year ?? 0));
    if (sort === 'citations') return [...kept].sort((a, b) => (b.paper.citation_count ?? 0) - (a.paper.citation_count ?? 0));
    return kept;
  }, [ranked, filter, sort]);

  useEffect(() => {
    if (!highlight) return;
    document.getElementById(`cascade-card-${highlight}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [highlight, tab]);

  const addedInRound1 = [...added.values()].filter((a) => a.round === 1);
  const inTargetVault = (id: string) => vaultPapers.some((p) => p.id === id) || [...added.values()].some((a) => a.id === id);

  const add = async (c: RoundCandidate) => {
    setAdding((prev) => new Set(prev).add(c.key));
    setAddError(null);
    try {
      const ids = (how: 'cites' | 'cited_by') => [...new Set(c.links.filter((l) => l.how === how).map((l) => l.seed_id))].filter(inTargetVault);
      const { id } = await onAddPaper({
        title: c.paper.title, authors: c.paper.authors, year: c.paper.year, doi: c.paper.doi,
        url: c.paper.doi ? `https://doi.org/${c.paper.doi}` : null, abstract: c.paper.abstract, journal: c.paper.venue, publication_type: 'article',
      }, { cites: ids('cites'), citedBy: ids('cited_by') });
      setAdded((prev) => new Map(prev).set(c.key, { id, title: c.paper.title, round: c.round }));
    } catch (error) {
      setAddError((error as Error).message || 'refhub could not add this paper.');
    } finally {
      setAdding((prev) => { const next = new Set(prev); next.delete(c.key); return next; });
    }
  };

  const origin = (c: RoundCandidate) => {
    if (c.round === 1) return <span className="font-mono text-[10.5px] text-muted-foreground">{rounds[1]?.body.topic ? 'from your topic search' : 'from your vault'}</span>;
    const parents = [...added.entries()].filter(([, a]) => a.round === 1 && c.links.some((l) => l.seed_id === a.id));
    const label = parents.length === 1 ? `from round 1 · ${parents[0][1].title ?? 'untitled'}` : `from round 1 · ${parents.length} papers`;
    return (
      <button
        type="button"
        title={parents.map(([, a]) => a.title).join('\n')}
        className="rounded-full border border-primary/40 px-2 py-0.5 font-mono text-[10.5px] text-primary hover:bg-primary/10"
        onClick={() => { setTab(1); setHighlight(parents[0]?.[0] ?? null); }}
      >
        {label}
      </button>
    );
  };

  const round = rounds[tab];
  const overCap = seedPapers.length > maxSeeds;
  const round2Seeds = addedInRound1.slice(0, maxSeeds).map((a) => a.id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={EXPAND_DIALOG_FRAME}>
        <DialogHeader className="dialog-mobile-safe-header shrink-0 border-b border-border/60 px-4 py-3 sm:px-6">
          <DialogTitle className="font-mono">// expand_vault()</DialogTitle>
          <DialogDescription className="font-mono text-xs">{vaultName} · {vaultPapers.length} papers</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 sm:px-6">
          {seedPapers.length === 0 && !rounds[1] && (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (topic.trim()) startRound(1, { topic: topic.trim() }); }}>
              <Input aria-label="topic" placeholder="a topic to start from…" value={topic} onChange={(e) => setTopic(e.target.value)} className="font-mono" />
              <Button type="submit" variant="glow" className="font-mono" disabled={!topic.trim()}>search</Button>
            </form>
          )}

          {overCap && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
                <span>{`${seeds.length} of ${seedPapers.length} selected`}</span>
                <Button size="sm" variant="ghost" className="h-6 px-2 font-mono text-xs" onClick={() => setPickingSeeds((v) => !v)}>change</Button>
                {pickingSeeds && <Button size="sm" variant="outline" className="h-6 px-2 font-mono text-xs" onClick={() => { setPickingSeeds(false); startRound(1, { seeds }); }}>expand again</Button>}
              </div>
              {pickingSeeds && <CascadeSeedPicker papers={seedPapers} selected={seeds} max={maxSeeds} onChange={setSeeds} />}
            </div>
          )}

          {rounds[1] && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Tabs value={String(tab)} onValueChange={(v) => setTab(Number(v) as 1 | 2)}>
                  <TabsList>
                    <TabsTrigger value="1" className="font-mono text-xs">round 1{tab === 1 ? ` · ${ranked.length}` : ''}</TabsTrigger>
                    <TabsTrigger value="2" className="font-mono text-xs" disabled={!rounds[2]}>round 2{tab === 2 ? ` · ${ranked.length}` : ''}</TabsTrigger>
                  </TabsList>
                </Tabs>
                {(round?.body.topic ? (['similar'] as ExpandSource[]) : SOURCES).map((s) => {
                  const st = round?.sources[s];
                  return (
                    <span key={s} data-testid={`source-${s}`} className={cn('flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10.5px]',
                      st?.state === 'done' ? 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300' : st?.state === 'error' ? 'border-destructive/50 text-destructive' : 'border-amber-500/40 text-amber-700 dark:text-amber-300')}>
                      {round?.body.topic ? 'topic' : SOURCE_LABEL[s]}{st?.state === 'done' ? ' ✓' : st?.state === 'loading' ? '…' : ''}
                      {st?.state === 'error' && (
                        <button type="button" className="underline" title={st.error} onClick={() => ask(tab, s, round!.body)}>retry</button>
                      )}
                    </span>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {FILTERS.map((f) => (
                  <Button key={f.value} size="sm" variant={filter === f.value ? 'glow' : 'outline'} className="h-7 rounded-full px-3 font-mono text-xs" onClick={() => setFilter(f.value)}>{f.label}</Button>
                ))}
                <select aria-label="sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="ml-auto h-7 rounded-md border border-border bg-background px-2 font-mono text-xs">
                  <option value="best">best match</option><option value="year">newest</option><option value="citations">most cited</option>
                </select>
              </div>
              {addError && <p role="alert" className="text-xs text-destructive">{addError}</p>}
              <div className="space-y-2">
                {shown.map((c) => (
                  <CascadeCandidateCard
                    key={c.key}
                    candidate={c}
                    seedTitle={titleOf}
                    origin={origin(c)}
                    added={added.has(c.key)}
                    adding={adding.has(c.key)}
                    highlighted={highlight === c.key && tab === 1}
                    onAdd={() => void add(c)}
                  />
                ))}
                {round && Object.values(round.sources).every((s) => s?.state !== 'loading') && shown.length === 0 && (
                  <p className="font-mono text-xs text-muted-foreground">// nothing found here</p>
                )}
              </div>
            </>
          )}
        </div>

        {rounds[1] && !rounds[2] && (
          <div className="dialog-mobile-safe-footer flex shrink-0 items-center gap-2 border-t border-border/60 px-4 py-3 sm:px-6">
            <span className="font-mono text-xs text-muted-foreground">
              {addedInRound1.length ? `${addedInRound1.length} added` : '// add papers to expand from them'}
            </span>
            <Button variant="glow" className="ml-auto font-mono text-xs" disabled={addedInRound1.length === 0} onClick={() => startRound(2, { seeds: round2Seeds })}>
              {`expand from the ${addedInRound1.length} you added → round 2`}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
