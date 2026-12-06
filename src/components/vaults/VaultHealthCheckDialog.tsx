import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowRight, Check, Play, RotateCcw, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import { SpinnerLoader } from '@/components/ui/loading';
import { Publication, PublicationTag } from '@/types/database';
import {
  HealthIssue,
  HealthIssueType,
  VaultHealthEnrichmentResult,
  computeVaultHealthScore,
  computeVaultHealthUserStats,
  groupHealthIssuesByType,
  runVaultHealthEnrichment,
  scanVaultHealth,
} from '@/lib/vaultHealthCheck';
import { SemanticScholarQueueProgress } from '@/lib/semanticScholar';
import { createPublicationSyncPatch, formatSyncValue, PublicationSyncDiff } from '@/lib/publicationSync';
import { VaultHealthGauge } from './VaultHealthGauge';

// Fixed display order for issue-type sections, grouped by importance tier
// (independent of the order issues happen to land in during the scan) so the
// report visually communicates "these are required, these are secondary,
// these are nice-to-have" rather than presenting every issue as equally bad.
const TIER_GROUPS: { label: string; types: HealthIssueType[] }[] = [
  {
    label: 'required',
    types: [
      'missing_title', 'missing_authors', 'missing_year',
      'missing_doi', 'missing_venue', 'missing_publication_type',
    ],
  },
  {
    label: 'secondary',
    types: [
      'missing_volume', 'missing_issue', 'missing_pages', 'missing_editor',
      'missing_publisher', 'missing_edition', 'missing_series', 'missing_isbn',
    ],
  },
  {
    label: 'supplementary',
    types: [
      'missing_pdf', 'missing_url', 'missing_keywords', 'missing_abstract',
      'missing_bibtex_key', 'malformed_bibtex_key',
    ],
  },
  {
    label: 'duplicates',
    types: ['possible_duplicate'],
  },
];

type HealthCheckPhase = 'report' | 'enriching' | 'review' | 'applying' | 'done';

interface VaultHealthCheckDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  publications: Publication[];
  /** Applies the patches; reports progress as it goes (done of total), so the dialog can show it. */
  onApplyDiffs: (
    patches: { publicationId: string; patch: Partial<Publication> }[],
    onProgress?: (done: number, total: number) => void,
  ) => Promise<void>;
  disabled?: boolean;
  /** Used only to compute the tier-4 "missing tags" info stat — omit and that stat is hidden. */
  publicationTags?: PublicationTag[];
  /** publicationId -> google-drive-attached PDF url, if any. Used only for the "missing drive pdf" info stat. */
  driveUrlsMap?: Record<string, string | null>;
}

function publicationLabel(publication: Publication | undefined): string {
  if (!publication) return 'unknown_publication';
  return publication.title?.trim() || publication.doi?.trim() || publication.id;
}

function getProgressValue(progress: SemanticScholarQueueProgress | null): number {
  if (!progress || progress.total === 0) return 0;
  return Math.round((progress.completed / progress.total) * 100);
}

type ReportRow =
  | { kind: 'group'; key: string; label: string }
  | { kind: 'section'; key: string; type: HealthIssueType; count: number }
  | { kind: 'issue'; key: string; issue: HealthIssue }
  | { kind: 'sectionEnd'; key: string; type: HealthIssueType; count: number; showAll: boolean };

/**
 * One row of the report. An issue type's card is drawn across its rows (top, sides, bottom), so the
 * report can be a flat list whose rows render only while on screen.
 */
function ReportRowView({
  row,
  pubById,
  onToggleShowAll,
}: {
  row: ReportRow;
  pubById: Map<string, Publication>;
  onToggleShowAll: (type: HealthIssueType) => void;
}) {
  switch (row.kind) {
    case 'group':
      return (
        <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/70 pt-1 pb-2">
          {`// ${row.label}`}
        </p>
      );
    case 'section':
      return (
        <p data-issue-type={row.type} className="rounded-t-lg border-2 border-b-0 px-3 pt-3 pb-2 font-mono text-sm font-bold text-foreground">
          {`// ${row.type} (${row.count})`}
        </p>
      );
    case 'issue':
      return (
        <p data-issue-type={row.issue.type} className="border-x-2 px-3 py-0.5 font-mono text-xs text-muted-foreground truncate">
          {publicationLabel(pubById.get(row.issue.publicationId))}
          {row.issue.type === 'possible_duplicate' && row.issue.duplicateOfPublicationId && (
            <span> ↔ {publicationLabel(pubById.get(row.issue.duplicateOfPublicationId))}</span>
          )}
        </p>
      );
    case 'sectionEnd':
      return (
        <div className="pb-2">
          <div className="rounded-b-lg border-2 border-t-0 px-3 pt-1 pb-3">
            {row.count > ISSUE_PREVIEW_COUNT && (
              <button
                type="button"
                onClick={() => onToggleShowAll(row.type)}
                className="font-mono text-xs text-primary hover:underline"
              >
                {row.showAll ? 'show_less' : `show_all (${row.count})`}
              </button>
            )}
          </div>
        </div>
      );
  }
}

// A large vault can have thousands of issues and changed fields: the report lists a preview per
// issue type, and both the report and the review render only the rows on screen past
// VIRTUALIZE_FROM_ROWS.
const ISSUE_PREVIEW_COUNT = 50;
const VIRTUALIZE_FROM_ROWS = 200;

const DiffRow = memo(function DiffRow({
  compositeKey,
  diff,
  checked,
  onToggle,
}: {
  compositeKey: string;
  diff: PublicationSyncDiff;
  checked: boolean;
  /** Stable across renders, so toggling one row re-renders only that row. */
  onToggle: (compositeKey: string) => void;
}) {
  return (
    <div
      onClick={() => onToggle(compositeKey)}
      className={`rounded-lg border p-3 cursor-pointer transition-all ${
        checked ? 'bg-muted/30 border-border' : 'bg-muted/5 border-border/30 opacity-40'
      }`}
    >
      <div className="flex items-start gap-3">
        <Checkbox
          id={compositeKey}
          checked={checked}
          onCheckedChange={() => onToggle(compositeKey)}
          onClick={(e) => e.stopPropagation()}
          className="mt-0.5 shrink-0"
        />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-mono font-bold text-foreground mb-2 tracking-wide">
            {diff.label}
          </div>
          <div className="grid grid-cols-[1fr_28px_1fr] gap-1 items-start text-xs">
            <div>
              <div className="font-mono text-neon-orange mb-1 font-semibold">current</div>
              <div className="break-words text-neon-orange/80 leading-relaxed">
                {formatSyncValue(diff.current)}
              </div>
            </div>
            <div className="flex items-center justify-center pt-4">
              <ArrowRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            </div>
            <div>
              <div className="font-mono text-neon-green mb-1 font-semibold">incoming</div>
              <div className="break-words text-neon-green/80 leading-relaxed">
                {formatSyncValue(diff.incoming)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

export function VaultHealthCheckDialog({
  open,
  onOpenChange,
  publications,
  onApplyDiffs,
  disabled,
  publicationTags,
  driveUrlsMap,
}: VaultHealthCheckDialogProps) {
  const [phase, setPhase] = useState<HealthCheckPhase>('report');
  const [progress, setProgress] = useState<SemanticScholarQueueProgress | null>(null);
  const [results, setResults] = useState<VaultHealthEnrichmentResult[]>([]);
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(new Set());
  const [lastSkippedCount, setLastSkippedCount] = useState(0);
  const [scannedIssues, setScannedIssues] = useState<HealthIssue[] | null>(null);
  const [showAllTypes, setShowAllTypes] = useState<Set<HealthIssueType>>(new Set());

  // Reset to a clean report each time the dialog is (re)opened.
  useEffect(() => {
    if (open) {
      setPhase('report');
      setProgress(null);
      setResults([]);
      setCheckedKeys(new Set());
      setLastSkippedCount(0);
      setScannedIssues(null);
      setShowAllTypes(new Set());
    }
  }, [open]);

  // The scan (duplicate detection compares papers pairwise) can take a second on a very large vault,
  // and only the report shows its result. So it runs only while the report shows, not for every
  // batch of papers an apply saves, and after the dialog has painted, so it opens at once with a
  // scanning indicator. A rescan (the vault changed) keeps the last result on screen until it ends.
  const showsReport = open && phase === 'report';
  useEffect(() => {
    if (!showsReport) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => setScannedIssues(scanVaultHealth(publications)), 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [showsReport, publications]);
  const scanning = scannedIssues === null;
  const issues = useMemo(() => scannedIssues ?? [], [scannedIssues]);
  const groupedIssues = useMemo(() => groupHealthIssuesByType(issues), [issues]);
  const healthScore = useMemo(() => computeVaultHealthScore(publications, issues), [publications, issues]);
  const pubById = useMemo(() => new Map(publications.map((p) => [p.id, p])), [publications]);
  const toggleShowAll = useCallback((type: HealthIssueType) => {
    setShowAllTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  }, []);
  const reportRows = useMemo(() => {
    const rows: ReportRow[] = [];
    for (const group of TIER_GROUPS) {
      const types = group.types.filter((type) => (groupedIssues[type]?.length ?? 0) > 0);
      if (types.length === 0) continue;
      rows.push({ kind: 'group', key: `g:${group.label}`, label: group.label });
      for (const type of types) {
        const typeIssues = groupedIssues[type];
        const showAll = showAllTypes.has(type);
        rows.push({ kind: 'section', key: `s:${type}`, type, count: typeIssues.length });
        (showAll ? typeIssues : typeIssues.slice(0, ISSUE_PREVIEW_COUNT)).forEach((issue, index) => {
          rows.push({ kind: 'issue', key: `i:${type}:${index}`, issue });
        });
        rows.push({ kind: 'sectionEnd', key: `e:${type}`, type, count: typeIssues.length, showAll });
      }
    }
    return rows;
  }, [groupedIssues, showAllTypes]);
  const hasDoiPublications = useMemo(() => publications.some((p) => !!p.doi), [publications]);

  const taggedPublicationIds = useMemo(() => {
    if (!publicationTags) return undefined;
    const set = new Set<string>();
    for (const pt of publicationTags) {
      if (pt.publication_id) set.add(pt.publication_id);
      if (pt.vault_publication_id) set.add(pt.vault_publication_id);
    }
    return set;
  }, [publicationTags]);

  const userStats = useMemo(
    () =>
      computeVaultHealthUserStats(publications, {
        hasTag: taggedPublicationIds ? (id) => taggedPublicationIds.has(id) : undefined,
        hasDriveUrl: driveUrlsMap ? (id) => !!driveUrlsMap[id] : undefined,
      }),
    [publications, taggedPublicationIds, driveUrlsMap],
  );

  const resultsWithDiffs = useMemo(() => results.filter((r) => r.diffs.length > 0), [results]);
  const totalDiffCount = useMemo(
    () => resultsWithDiffs.reduce((sum, r) => sum + r.diffs.length, 0),
    [resultsWithDiffs],
  );
  // A failed lookup yields `diffs: []`, which the filter above drops — without
  // surfacing these the user would be told the vault is already up to date even
  // when Semantic Scholar was rate-limited or unreachable for every paper.
  const failedResults = useMemo(() => results.filter((r) => !!r.error), [results]);

  const runEnrichment = async (forceRecheck = false) => {
    setPhase('enriching');
    setProgress(null);
    setLastSkippedCount(0);
    const { results: enrichmentResults, skippedCount } = await runVaultHealthEnrichment(
      publications,
      (p) => setProgress(p),
      { skipRecentMs: forceRecheck ? 0 : undefined },
    );
    setLastSkippedCount(skippedCount);
    setResults(enrichmentResults);
    // Default every incoming diff to selected, mirroring PublicationSyncDialog's convention.
    const allKeys = new Set<string>();
    for (const result of enrichmentResults) {
      for (const diff of result.diffs) {
        allKeys.add(`${result.publication.id}:${diff.field}`);
      }
    }
    setCheckedKeys(allKeys);
    setPhase('review');
  };

  const toggleDiff = useCallback((compositeKey: string) => {
    setCheckedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(compositeKey)) next.delete(compositeKey);
      else next.add(compositeKey);
      return next;
    });
  }, []);
  const allDiffKeys = useMemo(
    () => resultsWithDiffs.flatMap((r) => r.diffs.map((d) => `${r.publication.id}:${d.field}`)),
    [resultsWithDiffs],
  );
  const [applyProgress, setApplyProgress] = useState<{ done: number; total: number } | null>(null);

  // The review list as flat rows (a paper's heading, then its changed fields), for virtualizing.
  const reviewRows = useMemo(() => resultsWithDiffs.flatMap((result) => [
    { kind: 'heading' as const, key: `h:${result.publication.id}`, publication: result.publication },
    ...result.diffs.map((diff) => ({ kind: 'diff' as const, key: `${result.publication.id}:${diff.field}`, diff })),
  ]), [resultsWithDiffs]);
  const virtualize = reviewRows.length > VIRTUALIZE_FROM_ROWS;
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const reportListRef = useRef<HTMLDivElement>(null);
  const virtualizeReport = phase === 'report' && reportRows.length > VIRTUALIZE_FROM_ROWS;
  const reportVirtualizer = useVirtualizer({
    count: virtualizeReport ? reportRows.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => (reportRows[index]?.kind === 'issue' ? 20 : 40),
    overscan: 20,
    scrollMargin: reportListRef.current?.offsetTop ?? 0,
  });
  const virtualizer = useVirtualizer({
    count: virtualize ? reviewRows.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => (reviewRows[index]?.kind === 'heading' ? 32 : 112),
    overscan: 8,
    scrollMargin: listRef.current?.offsetTop ?? 0,
  });

  const checkedCount = checkedKeys.size;
  const canApply = !disabled && checkedCount > 0 && phase === 'review';

  const handleApply = async () => {
    if (!canApply) return;
    setPhase('applying');
    const patches: { publicationId: string; patch: Partial<Publication> }[] = [];
    for (const result of resultsWithDiffs) {
      const selectedDiffs = result.diffs.filter((d) =>
        checkedKeys.has(`${result.publication.id}:${d.field}`),
      );
      if (selectedDiffs.length === 0) continue;
      patches.push({ publicationId: result.publication.id, patch: createPublicationSyncPatch(selectedDiffs) });
    }
    setApplyProgress({ done: 0, total: patches.length });
    try {
      await onApplyDiffs(patches, (done, total) => setApplyProgress({ done, total }));
      setPhase('done');
    } catch {
      // Let the caller surface the error (e.g. via toast); just return the
      // user to the review phase so they aren't stuck on a dead-end spinner
      // and can retry without re-running enrichment.
      setPhase('review');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="dialog-mobile max-w-[100vw] sm:rounded-2xl sm:w-[95vw] sm:max-w-3xl sm:h-auto sm:min-h-[400px] sm:max-h-[85vh] flex flex-col bg-card/95 backdrop-blur-xl border-2 p-0 overflow-hidden">
        <DialogHeader className="shrink-0 px-6 pt-5 pb-3 border-b border-border/50">
          <DialogTitle className="text-xl sm:text-2xl font-bold font-mono">
            // vault_health_check
          </DialogTitle>
          <DialogDescription className="font-mono text-xs text-muted-foreground">
            {phase === 'report' && (scanning ? `// scanning_${publications.length}_papers...` : `// ${issues.length} issue${issues.length === 1 ? '' : 's'} found`)}
            {phase === 'enriching' && '// querying_semantic_scholar...'}
            {(phase === 'review' || phase === 'applying') && `// ${totalDiffCount} field${totalDiffCount === 1 ? '' : 's'} changed`}
            {phase === 'done' && '// health_check_complete'}
          </DialogDescription>
        </DialogHeader>

        <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto scrollbar-thin px-6 py-4 space-y-3">
          {phase === 'report' && scanning && (
            <div className="flex items-center gap-2 py-8 justify-center font-mono text-xs text-muted-foreground">
              <SpinnerLoader className="w-3.5 h-3.5" />
              <span>{`scanning_${publications.length}_papers...`}</span>
            </div>
          )}

          {phase === 'report' && !scanning && (
            <>
              {publications.length > 0 && (
                <VaultHealthGauge
                  scorePercent={healthScore.scorePercent}
                  completeCount={healthScore.completeCount}
                  totalCount={healthScore.totalCount}
                />
              )}
              {issues.length === 0 ? (
                <p className="font-mono text-xs text-muted-foreground py-8 text-center">// vault_looks_healthy</p>
              ) : virtualizeReport ? (
                <div ref={reportListRef} style={{ height: reportVirtualizer.getTotalSize(), position: 'relative' }}>
                  {reportVirtualizer.getVirtualItems().map((item) => {
                    const row = reportRows[item.index];
                    return (
                      <div
                        key={row.key}
                        data-index={item.index}
                        ref={reportVirtualizer.measureElement}
                        className="absolute left-0 right-0"
                        style={{ transform: `translateY(${item.start - reportVirtualizer.options.scrollMargin}px)` }}
                      >
                        <ReportRowView row={row} pubById={pubById} onToggleShowAll={toggleShowAll} />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div>
                  {reportRows.map((row) => (
                    <ReportRowView key={row.key} row={row} pubById={pubById} onToggleShowAll={toggleShowAll} />
                  ))}
                </div>
              )}
              {publications.length > 0 && (
                <div className="rounded-lg border-2 border-dashed border-border/50 p-3 space-y-1">
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/70">
                    // user_metadata (not scored)
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-muted-foreground">
                    {userStats.missingTagsCount != null && (
                      <span>{userStats.missingTagsCount}_missing_tags</span>
                    )}
                    <span>{userStats.missingNotesCount}_missing_notes</span>
                    {userStats.missingDriveUrlCount != null && (
                      <span>{userStats.missingDriveUrlCount}_missing_drive_pdf</span>
                    )}
                    <span>{userStats.unreadCount}_unread</span>
                  </div>
                </div>
              )}
            </>
          )}

          {phase === 'enriching' && (
            <div className="space-y-3 py-4">
              <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
                <SpinnerLoader className="w-3.5 h-3.5" />
                <span>processing_semantic_scholar_queue...</span>
              </div>
              <Progress value={getProgressValue(progress)} className="h-2" />
              {progress && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-muted-foreground">
                  <span>{progress.completed}/{progress.total}_done</span>
                  <span>{progress.succeeded}_ok</span>
                  {progress.failed > 0 && <span>{progress.failed}_failed</span>}
                  {progress.rateLimited > 0 && <span>{progress.rateLimited}_rate_limited</span>}
                </div>
              )}
            </div>
          )}

          {(phase === 'review' || phase === 'applying') && lastSkippedCount > 0 && (
            <div className="rounded-lg border border-border/50 p-3 space-y-1">
              <p className="font-mono text-xs text-muted-foreground">
                {`// ${lastSkippedCount}_skipped (checked < 24h ago)`}
              </p>
            </div>
          )}

          {(phase === 'review' || phase === 'applying') && failedResults.length > 0 && (
            <div className="rounded-lg border-2 border-neon-orange/40 p-3 space-y-1">
              <p className="font-mono text-sm font-bold text-neon-orange">
                {`// ${failedResults.length}_lookups_failed`}
              </p>
              <p className="font-mono text-xs text-muted-foreground break-words">
                {failedResults[0].error}
              </p>
            </div>
          )}

          {phase === 'applying' && applyProgress && (
            <div className="space-y-3 py-4">
              <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
                <SpinnerLoader className="w-3.5 h-3.5" />
                <span>{`applying_${applyProgress.done}_of_${applyProgress.total}_papers...`}</span>
              </div>
              <Progress value={applyProgress.total ? (applyProgress.done / applyProgress.total) * 100 : 0} className="h-2" />
            </div>
          )}

          {phase === 'review' && resultsWithDiffs.length > 0 && (
            <div className="flex items-center gap-3 font-mono text-xs">
              <button type="button" className="text-primary hover:underline" onClick={() => setCheckedKeys(new Set(allDiffKeys))}>
                select_all
              </button>
              <span className="text-muted-foreground">•</span>
              <button type="button" className="text-primary hover:underline" onClick={() => setCheckedKeys(new Set())}>
                select_none
              </button>
              <span className="text-muted-foreground">{`${checkedCount}_of_${allDiffKeys.length}_selected`}</span>
            </div>
          )}

          {phase === 'review' && (
            resultsWithDiffs.length === 0 ? (
              <p className="font-mono text-xs text-muted-foreground py-8 text-center">// no_metadata_changes_found</p>
            ) : virtualize ? (
              <div ref={listRef} style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
                {virtualizer.getVirtualItems().map((item) => {
                  const row = reviewRows[item.index];
                  return (
                    <div
                      key={row.key}
                      data-index={item.index}
                      ref={virtualizer.measureElement}
                      className="absolute left-0 right-0 pb-2"
                      style={{ transform: `translateY(${item.start - virtualizer.options.scrollMargin}px)` }}
                    >
                      {row.kind === 'heading' ? (
                        <h3 className="font-mono text-sm font-bold text-foreground truncate pt-2">{publicationLabel(row.publication)}</h3>
                      ) : (
                        <DiffRow compositeKey={row.key} diff={row.diff} checked={checkedKeys.has(row.key)} onToggle={toggleDiff} />
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              resultsWithDiffs.map((result) => (
                <div key={result.publication.id} className="space-y-2">
                  <h3 className="font-mono text-sm font-bold text-foreground truncate">
                    {publicationLabel(result.publication)}
                  </h3>
                  <div className="space-y-2">
                    {result.diffs.map((diff) => {
                      const compositeKey = `${result.publication.id}:${diff.field}`;
                      return (
                        <DiffRow
                          key={compositeKey}
                          compositeKey={compositeKey}
                          diff={diff}
                          checked={checkedKeys.has(compositeKey)}
                          onToggle={toggleDiff}
                        />
                      );
                    })}
                  </div>
                </div>
              ))
            )
          )}

          {phase === 'done' && (
            <p className="font-mono text-xs text-muted-foreground py-8 text-center">// changes_applied</p>
          )}
        </div>

        <DialogFooter className="shrink-0 px-6 py-4 border-t border-border/50 gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={phase === 'applying'} className="font-mono">
            <X className="w-4 h-4 mr-1.5" />
            close
          </Button>

          {phase === 'report' && (
            <>
              <Button
                variant="outline"
                onClick={() => void runEnrichment(true)}
                disabled={!hasDoiPublications}
                className="font-mono"
                title="Ignore the 24-hour cache and recheck every paper"
              >
                <RotateCcw className="w-4 h-4 mr-1.5" />
                recheck_all
              </Button>
              <Button
                variant="glow"
                onClick={() => void runEnrichment()}
                disabled={!hasDoiPublications}
                className="font-mono"
              >
                <Play className="w-4 h-4 mr-1.5" />
                run_enrichment
              </Button>
            </>
          )}

          {(phase === 'review' || phase === 'applying') && (
            <Button
              variant="glow"
              onClick={() => void handleApply()}
              disabled={!canApply}
              className="font-mono"
            >
              {phase === 'applying' ? (
                applyProgress ? `applying ${applyProgress.done}/${applyProgress.total}` : 'applying...'
              ) : (
                <><Check className="w-4 h-4 mr-1.5" />apply_selected ({checkedCount})</>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
