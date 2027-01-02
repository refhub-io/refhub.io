import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, GitMerge, Search } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { MergeCandidateCards } from './MergeCandidateCards';
import {
  DUPE_PRESETS,
  type DupeCandidate,
  type DupeHeuristicConfig,
  type DupePresetName,
  type DupeSignal,
  findDuplicateCandidates,
} from '@/lib/dupeDetection';
import {
  buildMergePlan,
  buildVaultMergePlan,
  executeMergePlan,
  executeVaultMergePlan,
  libraryMergeForCopies,
  refreshCandidatesAfterMerge,
  listFieldConflicts,
  listVaultConflicts,
  type Side,
  type VaultCopyRef,
} from '@/lib/dupeMerge';
import type { BibliographicField } from '@/lib/publicationSync';
import type { Publication, Vault } from '@/types/database';
import { showToast } from '@/lib/toast';
import { BibbiReaction } from '@/components/bibbi/BibbiReaction';
import type { MergeOutcome } from '@/lib/applyMergeLocally';
import { loadStoredPdfs, pdfAfterMerge } from '@/lib/mergePdfs';
import { getValidHttpUrl } from '@/lib/safeUrl';
import { MergePdfChoice, OpenLink, type StoredPdfs } from './MergePdfChoice';

/** The duplicates dialog's frame, shared with its loading dialog (LoadingDialog). */
export const DUPLICATES_DIALOG_FRAME = 'dialog-mobile max-w-[100vw] p-0 border-2 bg-card/95 backdrop-blur-xl overflow-hidden flex flex-col gap-0 min-h-0 sm:rounded-2xl sm:h-auto sm:w-[95vw] sm:max-w-2xl sm:max-h-[90vh]';

export interface DuplicateCheckDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  publications: Publication[];
  vaults: Vault[];
  vaultCopies: VaultCopyRef[];
  /** After a merge, with what changed: the page can update in place rather than load everything again. */
  onMergeComplete: (merged: MergeOutcome) => void;
  /**
   * Run in a vault: its copies merge into one there (merge_vault_copies), and an "also merge in
   * all_papers" checkbox merges the library papers behind them too. `loadLibrary` reads those papers
   * and their vault copies when a pair opens.
   */
  /** How many tags each paper has (by id), for the cards that compare the two. */
  tagCount?: (id: string) => number;
  scope?: { vaultId: string; userId?: string; loadLibrary: (ids: string[]) => Promise<{ originals: Publication[]; links: VaultCopyRef[] }> };
}

type WizardStep = 'configure' | 'review' | 'resolve';

const SIGNAL_LABELS: Record<DupeSignal, string> = {
  title: 'title_similarity',
  authors: 'author_overlap',
  year: 'year_match',
  venue: 'venue_similarity',
};

const pairKey = (c: DupeCandidate<Publication>) => [c.left.id, c.right.id].sort().join(':');

const fieldValueLabel = (value: unknown): string => {
  if (value == null || value === '') return '—';
  if (Array.isArray(value)) return value.join('; ');
  return String(value);
};

export function DuplicateCheckDialog({
  open,
  onOpenChange,
  publications,
  vaults,
  vaultCopies,
  onMergeComplete,
  scope,
  tagCount,
}: DuplicateCheckDialogProps) {
  const inVault = !!scope;
  const [alsoLibrary, setAlsoLibrary] = useState(false);
  const [libraryContext, setLibraryContext] = useState<{ originals: Publication[]; links: VaultCopyRef[] } | null>(null);
  const [step, setStep] = useState<WizardStep>('configure');
  const [config, setConfig] = useState<DupeHeuristicConfig>(DUPE_PRESETS.balanced);
  const [candidates, setCandidates] = useState<DupeCandidate<Publication>[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [active, setActive] = useState<DupeCandidate<Publication> | null>(null);
  const [survivor, setSurvivor] = useState<Side>('left');
  const [fieldChoices, setFieldChoices] = useState<Partial<Record<BibliographicField, Side>>>({});
  const [vaultChoices, setVaultChoices] = useState<Record<string, Side>>({});
  const [merging, setMerging] = useState(false);
  // The open pair's stored pdfs, and whose the person picked (the kept side's until they pick).
  const [pdfs, setPdfs] = useState<StoredPdfs>({ state: 'ready', urls: {} });
  const [pdfPick, setPdfPick] = useState<Side | null>(null);
  const openPair = useRef<string | null>(null);

  const originals = useMemo(() => {
    // Dashboard also injects standalone vault-copy pseudo-publications (original
    // vault_publications rows with no original_publication_id) alongside real
    // publications rows. Their `id` is a vault_publications id, not a publications
    // id — merging one would run publications-table ops against the wrong table.
    // In a vault, its copies are what's compared.
    if (inVault) return publications;
    const vaultCopyIds = new Set(vaultCopies.map((c) => c.id));
    return publications.filter((p) => !p.original_publication_id && !vaultCopyIds.has(p.id));
  }, [publications, vaultCopies, inVault]);

  // In all_papers, how many vaults each library paper is in: often the reason to keep one over the other.
  const vaultCount = useMemo(() => {
    if (inVault) return undefined;
    const counts = new Map<string, number>();
    for (const c of vaultCopies) if (c.original_publication_id) counts.set(c.original_publication_id, (counts.get(c.original_publication_id) ?? 0) + 1);
    return (id: string) => counts.get(id) ?? 0;
  }, [vaultCopies, inVault]);

  const vaultNames = useMemo(() => new Map(vaults.map((v) => [v.id, v.name])), [vaults]);

  const visibleCandidates = candidates.filter((c) => !dismissed.has(pairKey(c)));

  const runScan = () => {
    setCandidates(findDuplicateCandidates(originals, config));
    setDismissed(new Set());
    setStep('review');
  };

  const openResolve = (candidate: DupeCandidate<Publication>) => {
    setActive(candidate);
    // default survivor: the older row
    setSurvivor(candidate.left.created_at <= candidate.right.created_at ? 'left' : 'right');
    setFieldChoices({});
    setVaultChoices({});
    setAlsoLibrary(false);
    setLibraryContext(null);
    setStep('resolve');
    // Their stored pdfs: both with one means the person picks which stays; the merge waits for this.
    const key = pairKey(candidate);
    openPair.current = key;
    setPdfPick(null);
    setPdfs({ state: 'loading' });
    loadStoredPdfs([candidate.left.id, candidate.right.id], scope ? 'vault' : 'library').then(
      (urls) => { if (openPair.current === key) setPdfs({ state: 'ready', urls }); },
      (error: Error) => { if (openPair.current === key) setPdfs({ state: 'error', message: error.message }); },
    );
    if (scope) {
      const ids = [candidate.left.original_publication_id, candidate.right.original_publication_id].filter((id): id is string => !!id);
      void scope.loadLibrary(ids).then(setLibraryContext, () => setLibraryContext({ originals: [], links: [] }));
    }
  };

  /** The library merge "also merge in all_papers" would run, or null where it can't. */
  const libraryPlan = (active && scope && libraryContext)
    ? libraryMergeForCopies(active.left, active.right, survivor, fieldChoices, libraryContext.originals, libraryContext.links, scope.userId)
    : null;

  const updateSignal = (signal: DupeSignal, patch: Partial<{ enabled: boolean; weight: number }>) => {
    setConfig((prev) => ({
      ...prev,
      signals: { ...prev.signals, [signal]: { ...prev.signals[signal], ...patch } },
    }));
  };

  const applyPreset = (name: DupePresetName) => setConfig(DUPE_PRESETS[name]);

  const handleMerge = async (overrideChoices?: Partial<Record<BibliographicField, Side>>) => {
    if (!active) return;
    setMerging(true);
    try {
      const choices = overrideChoices ?? fieldChoices;
      const pdfUrls = pdfs.state === 'ready' ? pdfs.urls : {};
      // A pick only means something when both sides have a stored pdf.
      const pdfSide = pdfUrls[active.left.id] && pdfUrls[active.right.id] ? (pdfPick ?? survivor) : undefined;
      const keptTitle = (survivor === 'left' ? active.left : active.right).title;
      let merged: { survivorId: string; loserId: string; survivorPatch: Partial<Publication> };
      if (scope) {
        const plan = buildVaultMergePlan(scope.vaultId, active.left, active.right, { survivor, fieldChoices: choices, pdfSide });
        const library = alsoLibrary && active ? libraryMergeForCopies(active.left, active.right, survivor, choices, libraryContext?.originals ?? [], libraryContext?.links ?? [], scope.userId) : null;
        await executeVaultMergePlan(plan, library);
        showToast({
          title: library ? 'Copies merged, here and in all papers' : 'Copies merged in this vault',
          description: `Kept "${keptTitle}".`,
          source: null,
        });
        merged = { survivorId: plan.keepCopyId, loserId: plan.dropCopyId, survivorPatch: plan.copyPatch };
      } else {
        const plan = buildMergePlan(active.left, active.right, vaultCopies, { survivor, fieldChoices: choices, vaultChoices, pdfSide });
        await executeMergePlan(plan);
        showToast({
          title: 'Papers merged',
          description: `Kept "${keptTitle}"; re-pointed ${plan.repointCopyIds.length} vault ${plan.repointCopyIds.length === 1 ? 'copy' : 'copies'}.`,
          // Centred: the merge button it would anchor to goes with the view it was on.
          source: null,
        });
        merged = plan;
      }
      // Pairs with the deleted paper go; the kept paper's pairs show its merged fields, scored again.
      setCandidates((prev) => refreshCandidatesAfterMerge(prev, merged, config));
      setActive(null);
      setStep('review');
      const pickedId = pdfSide ? (pdfSide === 'left' ? active.left.id : active.right.id) : undefined;
      onMergeComplete({
        survivorId: merged.survivorId, loserId: merged.loserId, survivorPatch: merged.survivorPatch,
        pdfUrl: pdfAfterMerge(pdfUrls, merged.survivorId, merged.loserId, pickedId),
      });
    } catch (error) {
      showToast({
        title: 'Merge failed',
        description: (error as Error).message,
        severity: 'error',
      });
    } finally {
      setMerging(false);
    }
  };

  const takeAll = (side: Side) => {
    if (!active) return;
    const all: Partial<Record<BibliographicField, Side>> = {};
    for (const conflict of listFieldConflicts(active.left, active.right)) {
      all[conflict.field] = side;
    }
    setFieldChoices(all);
    void handleMerge(all);
  };

  const renderConfigure = () => (
    <div className="space-y-5 font-mono">
      <div className="flex gap-2">
        {(['strict', 'balanced', 'loose'] as DupePresetName[]).map((name) => (
          <Button key={name} variant="outline" size="sm" className="font-mono" onClick={() => applyPreset(name)}>
            {name}
          </Button>
        ))}
      </div>

      {(Object.keys(SIGNAL_LABELS) as DupeSignal[]).map((signal) => (
        <div key={signal} className="flex items-center gap-4">
          <Switch
            checked={config.signals[signal].enabled}
            onCheckedChange={(enabled) => updateSignal(signal, { enabled })}
            aria-label={`toggle ${SIGNAL_LABELS[signal]}`}
          />
          <Label className="w-40 text-sm">{SIGNAL_LABELS[signal]}</Label>
          <Slider
            className="flex-1"
            min={0}
            max={100}
            step={5}
            disabled={!config.signals[signal].enabled}
            value={[Math.round(config.signals[signal].weight * 100)]}
            onValueChange={([v]) => updateSignal(signal, { weight: v / 100 })}
            aria-label={SIGNAL_LABELS[signal]}
          />
          <span className="w-10 text-right text-xs text-muted-foreground">
            {Math.round(config.signals[signal].weight * 100)}%
          </span>
        </div>
      ))}

      <div className="flex items-center gap-4 border-t pt-4">
        <Label className="w-40 text-sm">threshold</Label>
        <Slider
          className="flex-1"
          min={30}
          max={100}
          step={5}
          value={[Math.round(config.threshold * 100)]}
          onValueChange={([v]) => setConfig((prev) => ({ ...prev, threshold: v / 100 }))}
          aria-label="threshold"
        />
        <span className="w-10 text-right text-xs text-muted-foreground">{Math.round(config.threshold * 100)}%</span>
      </div>

      <p className="text-xs text-muted-foreground">// exact_doi_matches_always_score_100%</p>

      <Button onClick={runScan} variant="glow" className="w-full font-mono">
        <Search className="mr-2 h-4 w-4" />
        {inVault ? `scan_vault (${originals.length} papers)` : `scan_library (${originals.length.toLocaleString()} of your papers)`}
      </Button>
      {/* all_papers also lists copies in vaults (shared with you, or with no paper of their own in your
          library): a library merge can't take them, so they're merged in their vault instead */}
      {!inVault && publications.length > originals.length && (
        <p className="text-xs text-muted-foreground">
          // {(publications.length - originals.length).toLocaleString()} copies in vaults aren't scanned here: they aren't papers of your own library. run find_duplicates in their vault to merge them there.
        </p>
      )}
    </div>
  );

  const renderReview = () => (
    <div className="space-y-3 font-mono">
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="sm" className="font-mono" disabled={merging} onClick={() => setStep('configure')}>
          <ArrowLeft className="mr-1 h-4 w-4" /> tune
        </Button>
        <span className="text-xs text-muted-foreground">
          {visibleCandidates.length} candidate_pair{visibleCandidates.length === 1 ? '' : 's'}
        </span>
      </div>

      {visibleCandidates.length === 0 ? (
        <div className="py-10 text-center">
          <BibbiReaction mood="approval" size="md" className="mb-3" />
          <p className="text-sm text-muted-foreground">// no_duplicates_found_above_threshold</p>
        </div>
      ) : (
        <ScrollArea className="sm:h-[420px] sm:pr-3">
          <div className="space-y-2">
            {visibleCandidates.map((candidate) => (
              <div key={pairKey(candidate)} className="rounded-lg border-2 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1 text-sm">
                    <p className="truncate font-semibold">{candidate.left.title}</p>
                    <p className="truncate font-semibold">{candidate.right.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {candidate.left.year ?? '—'} / {candidate.right.year ?? '—'} ·{' '}
                      {(candidate.left.authors ?? []).slice(0, 2).join(', ') || '—'}
                    </p>
                  </div>
                  <Badge variant={candidate.result.score >= 0.9 ? 'destructive' : 'secondary'} className="font-mono">
                    {Math.round(candidate.result.score * 100)}%
                  </Badge>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {candidate.result.breakdown.map((s) => (
                    <span key={s.signal} className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      {s.signal}:{Math.round(s.score * 100)}%
                    </span>
                  ))}
                </div>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="glow" className="font-mono" onClick={() => openResolve(candidate)}>
                    <GitMerge className="mr-1 h-3 w-3" /> resolve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="font-mono"
                    onClick={() => setDismissed((prev) => new Set([...prev, pairKey(candidate)]))}
                  >
                    not_a_dupe
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>
      )}
    </div>
  );

  const renderResolve = () => {
    if (!active) return null;
    const conflicts = listFieldConflicts(active.left, active.right);
    const vaultConflicts = inVault ? [] : listVaultConflicts(active.left.id, active.right.id, vaultCopies);

    const sideLabel = (side: Side) =>
      side === 'left' ? active.left.title : active.right.title;

    return (
      <div className="space-y-4 font-mono">
        <Button variant="ghost" size="sm" className="font-mono" disabled={merging} onClick={() => { setActive(null); setStep('review'); }}>
          <ArrowLeft className="mr-1 h-4 w-4" /> back
        </Button>

        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">// which one to keep (it keeps its id; pick the details that differ below)</Label>
          <MergeCandidateCards
            left={active.left}
            right={active.right}
            survivor={survivor}
            onChoose={setSurvivor}
            tagCount={tagCount}
            vaultCount={vaultCount}
            disabled={merging}
          />
        </div>

        <div data-merge-fields className="sm:max-h-[300px] sm:overflow-y-auto sm:pr-3 sm:[scrollbar-gutter:stable]">
          <div className="space-y-3">
            {conflicts.length === 0 ? (
              <p className="text-xs text-muted-foreground">// no_field_conflicts — metadata merges cleanly</p>
            ) : (
              conflicts.map((conflict) => (
                <div key={conflict.field} className="rounded-lg border-2 p-2 text-xs">
                  <p className="mb-1 font-semibold">{conflict.field}</p>
                  {(['left', 'right'] as Side[]).map((side) => {
                    const selected = (fieldChoices[conflict.field] ?? survivor) === side;
                    const value = side === 'left' ? conflict.left : conflict.right;
                    // a link (the pdf's, the paper's) can be opened to compare before picking
                    const href = conflict.field === 'pdf_url' || conflict.field === 'url' ? getValidHttpUrl(String(value)) : null;
                    return (
                      <div key={side} className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setFieldChoices((prev) => ({ ...prev, [conflict.field]: side }))}
                          className={`block min-w-0 flex-1 rounded border px-2 py-1 text-left [overflow-wrap:anywhere] ${
                            selected
                              ? 'border-primary bg-primary/10'
                              : 'border-transparent hover:bg-muted'
                          }`}
                          aria-pressed={selected}
                        >
                          {fieldValueLabel(value)}
                        </button>
                        {href && <OpenLink href={href} label="open link" />}
                      </div>
                    );
                  })}
                </div>
              ))
            )}

            <MergePdfChoice pdfs={pdfs} leftId={active.left.id} rightId={active.right.id} survivor={survivor} pdfSide={pdfPick ?? survivor} onPick={setPdfPick} inVault={inVault} />

            {vaultConflicts.length > 0 && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs text-muted-foreground">
                  // both_papers_live_in_these_vaults — pick whose notes/tags survive per vault
                </p>
                {vaultConflicts.map((conflict) => (
                  <div key={conflict.vault_id} className="rounded-lg border-2 p-2 text-xs">
                    <p className="mb-1 font-semibold">{vaultNames.get(conflict.vault_id) ?? conflict.vault_id}</p>
                    {(['left', 'right'] as Side[]).map((side) => {
                      const selected = (vaultChoices[conflict.vault_id] ?? survivor) === side;
                      return (
                        <button
                          key={side}
                          type="button"
                          onClick={() => setVaultChoices((prev) => ({ ...prev, [conflict.vault_id]: side }))}
                          className={`block w-full truncate rounded border px-2 py-1 text-left ${
                            selected
                              ? 'border-primary bg-primary/10'
                              : 'border-transparent hover:bg-muted'
                          }`}
                          aria-pressed={selected}
                        >
                          keep annotations of: {sideLabel(side)}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* what the merge changes, in the same place in both modes */}
        {!inVault && (
          <p className="rounded-lg border-2 p-2 text-xs text-muted-foreground">
            merges in your library: every vault holding either paper then shows the kept one.
          </p>
        )}
        {inVault && (
          <div className="flex items-start gap-3 rounded-lg border-2 p-2 text-xs">
            <Checkbox
              id="dupe-also-library"
              checked={alsoLibrary && !!libraryPlan}
              disabled={!libraryPlan || merging}
              onCheckedChange={(v) => setAlsoLibrary(v === true)}
              className="mt-0.5 size-5"
            />
            <div className="min-w-0 space-y-1">
              <Label htmlFor="dupe-also-library" className="font-mono text-xs font-semibold">also merge in all_papers</Label>
              <p className="text-muted-foreground">
                {libraryContext == null
                  ? 'checking your library…'
                  : libraryPlan
                    ? 'merges the two papers in your library too: every other vault holding either then shows the kept one. off: only this vault changes.'
                    : 'available only when both copies come from two different papers in your library. only this vault changes.'}
              </p>
            </div>
          </div>
        )}

        {/* on phones the actions stay at the bottom of the screen: the lists above flow in the dialog's one scroll */}
        <div className="flex flex-wrap gap-2 border-t pt-3 max-sm:sticky max-sm:bottom-0 max-sm:-mx-4 max-sm:bg-card max-sm:px-4 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button size="sm" variant="outline" className="font-mono" disabled={merging} onClick={() => takeAll('left')}>
            all_left
          </Button>
          <Button size="sm" variant="outline" className="font-mono" disabled={merging} onClick={() => takeAll('right')}>
            all_right
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="ml-auto font-mono"
            disabled={merging}
            onClick={() => {
              setDismissed((prev) => (active ? new Set([...prev, pairKey(active)]) : prev));
              setActive(null);
              setStep('review');
            }}
          >
            keep_both
          </Button>
          <Button size="sm" variant="glow" className="font-mono" disabled={merging || pdfs.state === 'loading'} onClick={() => handleMerge()}>
            <GitMerge className="mr-1 h-3 w-3" />
            {merging ? 'merging…' : 'merge'}
          </Button>
        </div>
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!merging) onOpenChange(next); }}>
      <DialogContent className={DUPLICATES_DIALOG_FRAME}>
        <DialogHeader className="p-4 sm:p-6 pb-0">
          <DialogTitle className="font-mono text-xl font-bold">find_duplicates</DialogTitle>
          <DialogDescription className="font-mono text-sm">
            {step === 'configure' && '// tune_the_matching_heuristic_then_scan'}
            {step === 'review' && '// review_scored_candidate_pairs'}
            {step === 'resolve' && (inVault ? '// resolve_git_style — pick fields; both copies\' tags and notes stay' : '// resolve_git_style — pick fields and annotations to keep')}
          </DialogDescription>
        </DialogHeader>
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 sm:p-6 pt-4">
          {step === 'configure' && renderConfigure()}
          {step === 'review' && renderReview()}
          {step === 'resolve' && renderResolve()}
        </div>
      </DialogContent>
    </Dialog>
  );
}
