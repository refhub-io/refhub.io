import { useState, useEffect, useCallback, useRef } from 'react';
import { logger } from '@/lib/logger';
import { Vault, VAULT_CATEGORIES, Publication } from '@/types/database';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { UnsavedChangesDialog } from '@/components/ui/unsaved-changes-dialog';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { KbdHint } from '@/components/ui/KbdHint';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { VaultSectionsPanel } from './VaultSectionsPanel';
import { VaultRelationshipsPanel } from './VaultRelationshipsPanel';
import { VaultShareSection } from './VaultShareSection';
import { VaultAccessRequestsSection } from './VaultAccessRequestsSection';
import { useVaultShares } from '@/hooks/useVaultShares';
import { useIncomingAccessRequests } from '@/hooks/useIncomingAccessRequests';
import { useHotkeys, useDialogKeyboardContext } from '@/hooks/useKeyboardNavigation';
import { Lock, Users, Globe, Trash2, Copy, Check, Link2, X, Save, Plus, Bell, ChevronDown, Archive, Settings, Layers } from 'lucide-react';
import { cn } from '@/lib/utils';
import { createVaultPublicSlugCandidate, normalizeVaultPublicSlug } from '@/lib/vaultSlug';
import type { RelationshipSuggestion } from '@/lib/relationshipSuggestions';
import { runVaultRelationshipScan } from '@/lib/vaultRelationshipScan';
import { suggestionKey } from '@/lib/relationshipSuggestions';
import type { SemanticScholarQueueProgress } from '@/lib/semanticScholar';
import type { PublicationRelation } from '@/types/database';
import { showError, showToast } from '@/lib/toast';
import { formatVaultPublication } from '@/lib/formatVaultPublication';
import { fetchAllRows } from '@/lib/fetchAllRows';
import { fetchRelationsForPublicationIds } from '@/lib/fetchRelations';

type VaultVisibility = 'private' | 'protected' | 'public';

const VAULT_COLORS = [
  '#a855f7', // Purple
  '#ec4899', // Pink
  '#f43f5e', // Rose
  '#ef4444', // Red
  '#f97316', // Orange
  '#eab308', // Yellow
  '#22c55e', // Green
  '#14b8a6', // Teal
  '#06b6d4', // Cyan
  '#3b82f6', // Blue
];

interface VaultDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vault?: Vault | null;
  initialRequestId?: string;
  onSave?: (data: Partial<Vault>) => Promise<Vault | void>;
  onUpdate?: () => void;
  onDelete?: (vault: Vault) => void;
  onArchive?: (vault: Vault) => void;
  onPublicationsChange?: (next: Publication[]) => void;
}

export function VaultDialog({ open, onOpenChange, vault, initialRequestId, onSave, onUpdate, onDelete, onArchive, onPublicationsChange }: VaultDialogProps) {
  const { user } = useAuth();
  const shareFormRef = useRef<HTMLFormElement>(null);
  const publicLinkButtonRef = useRef<HTMLDivElement>(null);
  // Anchored to the TabsList (a plain block element), not the individual
  // trigger — that trigger is a grid item inside a `grid grid-cols-2`
  // TabsList, and quoterm's inline render mode inserts the toast as a DOM
  // sibling of its source, which turned it into an extra grid cell and blew
  // up the layout. Anchoring one level up keeps it outside the grid.
  const sectionsHintAnchorRef = useRef<HTMLDivElement>(null);
  // Tracks the currently-shown "must be public" hint so repeated clicks on
  // the disabled tab replace it instead of stacking duplicates.
  const sectionsHintHandleRef = useRef<ReturnType<typeof showToast> | null>(null);
  // Same anchoring rule as sectionsHintAnchorRef above — wraps the whole
  // TabsContent (a plain block), not anything inside VaultRelationshipsPanel's
  // own flex/grid rows, so quoterm's inline insertion can't land inside one.
  const relationshipsPanelAnchorRef = useRef<HTMLDivElement>(null);
  // Who the vault is shared with, and the requests to join it: the owner's, while the dialog is open.
  const sharing = useVaultShares({ vault, open, userId: user?.id, userEmail: user?.email, toastSource: shareFormRef, onChange: onUpdate });
  const accessRequests = useIncomingAccessRequests({
    vault, open, userId: user?.id, highlightId: initialRequestId, toastSource: shareFormRef, onApproved: () => { void sharing.refresh(); onUpdate?.(); },
  });

  const [activeTab, setActiveTab] = useState<'settings' | 'sections' | 'relationships'>('settings');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(VAULT_COLORS[0]);
  const [category, setCategory] = useState<string>('');
  const [abstract, setAbstract] = useState('');
  const [visibility, setVisibility] = useState<VaultVisibility>('private');
  const [saving, setSaving] = useState(false);

  const [publicSlug, setPublicSlug] = useState('');
  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null);
  const [checkingSlug, setCheckingSlug] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [isForkedVault, setIsForkedVault] = useState(false);
  const [relationshipSuggestions, setRelationshipSuggestions] = useState<RelationshipSuggestion[]>([]);
  const [scanningRelationships, setScanningRelationships] = useState(false);
  const [relationshipScanProgress, setRelationshipScanProgress] = useState<SemanticScholarQueueProgress | null>(null);
  const [approvingRelationshipKey, setApprovingRelationshipKey] = useState<string | null>(null);
  const [showPendingRelationshipsDialog, setShowPendingRelationshipsDialog] = useState(false);
  // Only meaningful once a plain scan has actually skipped something —
  // offering "force" before that would bypass a cache that has nothing to
  // bypass yet.
  const [canForceRescan, setCanForceRescan] = useState(false);
  // Failed + rate-limited count from the most recently completed scan. A
  // failed/rate-limited paper's DOI is never written to the skip-cache (see
  // vaultRelationshipScan.ts), so a plain rescan already retries exactly
  // these papers first — this only tracks the count to surface a dedicated
  // "rescan_failed" affordance instead of leaving the user to guess whether
  // clicking "scan for relationships" again is worth it.
  const [lastScanFailedCount, setLastScanFailedCount] = useState(0);
  // Fetched by fetchVaultRelationshipData below, scoped to `vault.id` — never
  // trust a caller-supplied publications/relations list here. A dialog opened
  // for vault B from a page whose own state is scoped to vault A (e.g. the
  // sidebar's per-vault settings gear on VaultDetail) would otherwise scan
  // and label vault A's data as vault B's.
  const [vaultPublications, setVaultPublications] = useState<Publication[]>([]);
  const [vaultRelations, setVaultRelations] = useState<PublicationRelation[]>([]);
  const isArchived = !!vault?.archived_at;
  const slugCheckTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isInitialLoadRef = useRef(true);
  const accessRequestsSectionRef = useRef<HTMLDivElement | null>(null);
  const initialValuesRef = useRef<{ name: string; description: string; color: string; category: string; abstract: string; visibility: VaultVisibility; publicSlug: string } | null>(null);

  const syncSavedValues = useCallback(() => {
    initialValuesRef.current = {
      name,
      description,
      color,
      category,
      abstract,
      visibility: isForkedVault ? 'public' : visibility,
      publicSlug: (isForkedVault || visibility === 'public') ? (publicSlug || createVaultPublicSlugCandidate(name)) : '',
    };
    setHasUnsavedChanges(false);
  }, [name, description, color, category, abstract, visibility, publicSlug, isForkedVault]);

  useDialogKeyboardContext(open, 'dialog');

  const getVisibility = (v: Vault): VaultVisibility => {
    return v.visibility || 'private';
  };

  const ensureUniquePublicSlug = useCallback(async (desiredSlug: string) => {
    const baseSlug = normalizeVaultPublicSlug(desiredSlug) || createVaultPublicSlugCandidate(name);

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const suffix = attempt === 0 ? '' : `-${attempt + 1}`;
      const candidate = `${baseSlug.slice(0, 50 - suffix.length)}${suffix}`;

      const { data, error } = await supabase
        .from('vaults')
        .select('id')
        .eq('public_slug', candidate)
        .maybeSingle();

      if (error) throw error;
      if (!data || data.id === vault?.id) return candidate;
    }

    return `${baseSlug.slice(0, 41)}-${Date.now().toString(36)}`;
  }, [name, vault?.id]);

  const buildSavePayload = useCallback(async (): Promise<Partial<Vault>> => {
    const shouldHavePublicSlug = isForkedVault || visibility === 'public';
    const resolvedPublicSlug = shouldHavePublicSlug
      ? await ensureUniquePublicSlug(publicSlug || name)
      : null;

    if (shouldHavePublicSlug && resolvedPublicSlug !== publicSlug) {
      setPublicSlug(resolvedPublicSlug);
    }

    return {
      name,
      description: description || null,
      color,
      category: category || null,
      abstract: abstract || null,
      visibility: isForkedVault ? 'public' : visibility,
      public_slug: resolvedPublicSlug,
    };
  }, [abstract, category, color, description, ensureUniquePublicSlug, isForkedVault, name, publicSlug, visibility]);

  // Scoped strictly to `vaultId` — this is what makes the relationships tab
  // safe to show regardless of which page renders VaultDialog, and immune to
  // the caller passing (or not passing) publications data for a different vault.
  const fetchVaultRelationshipData = useCallback(async (vaultId: string) => {
    // .order('id') is a tiebreaker: .range() pagination isn't stable across
    // pages without a fully deterministic sort, and created_at alone can tie.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: vaultPubs, error: vaultPubsError } = await fetchAllRows<any>((from, to) =>
      supabase
        .from('vault_publications')
        .select('*')
        .eq('vault_id', vaultId)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to)
    );

    if (vaultPubsError) {
      logger.error('VaultDialog', 'fetchVaultRelationshipData: vault_publications fetch failed', vaultPubsError);
      return;
    }

    const rows = vaultPubs;
    setVaultPublications(rows.map(formatVaultPublication));

    const idsSet = new Set<string>([
      ...rows.map((vp) => vp.id).filter(Boolean),
      ...rows.map((vp) => vp.original_publication_id).filter(Boolean),
    ]);

    if (idsSet.size === 0) {
      setVaultRelations([]);
      return;
    }

    // Filtered server-side to this vault's own publication ids and paged (the shared helper
    // the vault page, public vault and Codex use), in chunks so a large vault can't push the
    // id list past URL length limits.
    const { data: allRelations, error: relationsError } = await fetchRelationsForPublicationIds(supabase, Array.from(idsSet));

    if (relationsError) {
      logger.error('VaultDialog', 'fetchVaultRelationshipData: publication_relations fetch failed', relationsError);
      return;
    }

    // Client-side filter kept as a defensive backstop against the server-side
    // .or() scoping above, cheap since idsSet is already computed.
    setVaultRelations(
      (allRelations || []).filter(
        (rel) => idsSet.has(rel.publication_id) || idsSet.has(rel.related_publication_id),
      ),
    );
  }, []);

  useEffect(() => {
    isInitialLoadRef.current = true; // Reset on dialog open
    setHasUnsavedChanges(false); // Reset unsaved changes on dialog open
    setIsForkedVault(false);
    if (vault) {
      const initialName = vault.name;
      const initialDescription = vault.description || '';
      const initialColor = vault.color;
      const initialCategory = vault.category || '';
      const initialAbstract = vault.abstract || '';
      const initialVisibility = getVisibility(vault);
      const initialPublicSlug = vault.public_slug || createVaultPublicSlugCandidate(vault.name);
      
      setName(initialName);
      setDescription(initialDescription);
      setColor(initialColor);
      setCategory(initialCategory);
      setAbstract(initialAbstract);
      setVisibility(initialVisibility);
      setPublicSlug(initialPublicSlug);
      
      // Store initial values for change detection
      initialValuesRef.current = {
        name: initialName,
        description: initialDescription,
        color: initialColor,
        category: initialCategory,
        abstract: initialAbstract,
        visibility: initialVisibility,
        publicSlug: initialPublicSlug,
      };
    } else {
      const randomColor = VAULT_COLORS[Math.floor(Math.random() * VAULT_COLORS.length)];
      setName('');
      setDescription('');
      setColor(randomColor);
      setCategory('');
      setAbstract('');
      setVisibility('private');
      setPublicSlug('');
      
      // Store initial values for new vault
      initialValuesRef.current = {
        name: '',
        description: '',
        color: randomColor,
        category: '',
        abstract: '',
        visibility: 'private',
        publicSlug: '',
      };
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vault?.id, open]);

  // Relationship-scan data is intentionally on its own effect, separate from
  // the settings-form reset above: it always resets on a vault switch (never
  // carries stale suggestions from a previously-viewed vault into this one)
  // and only fetches when there's an actual vault to scope the query to.
  const scanVaultId = vault?.id ?? null;
  useEffect(() => {
    setRelationshipSuggestions([]);
    setCanForceRescan(false);
    setRelationshipScanProgress(null);
    setApprovingRelationshipKey(null);
    setLastScanFailedCount(0);
    if (!scanVaultId || !open) {
      setVaultPublications([]);
      setVaultRelations([]);
      return;
    }
    fetchVaultRelationshipData(scanVaultId).catch((err) => {
      logger.error('VaultDialog', 'fetchVaultRelationshipData failed:', err);
    });
  }, [scanVaultId, open, fetchVaultRelationshipData]);

  useEffect(() => {
    if (!vault || !open) {
      setIsForkedVault(false);
      return;
    }

    let cancelled = false;

    supabase
      .from('vault_forks')
      .select('id')
      .eq('forked_vault_id', vault.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) {
          setIsForkedVault(Boolean(data));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [vault, open]);

  useEffect(() => {
    if (isForkedVault && visibility !== 'public') {
      setVisibility('public');
    }
  }, [isForkedVault, visibility]);

  // Track unsaved changes
  useEffect(() => {
    // Skip on initial load
    if (isInitialLoadRef.current) {
      isInitialLoadRef.current = false;
      return;
    }
    
    if (!initialValuesRef.current) return;
    
    const initial = initialValuesRef.current;
    const hasChanges = 
      name !== initial.name ||
      description !== initial.description ||
      color !== initial.color ||
      category !== initial.category ||
      abstract !== initial.abstract ||
      visibility !== initial.visibility ||
      publicSlug !== initial.publicSlug;
    
    setHasUnsavedChanges(hasChanges);
  }, [name, description, color, category, abstract, visibility, publicSlug]);

  // Check slug availability (debounced)
  useEffect(() => {
    if (!publicSlug || visibility !== 'public') {
      setSlugAvailable(null);
      setCheckingSlug(false);
      return;
    }

    // Clear previous timeout
    if (slugCheckTimeoutRef.current) {
      clearTimeout(slugCheckTimeoutRef.current);
    }

    setCheckingSlug(true);

    slugCheckTimeoutRef.current = setTimeout(async () => {
      try {
        const { data, error } = await supabase
          .from('vaults')
          .select('id')
          .eq('public_slug', publicSlug)
          .maybeSingle();

        if (error) throw error;

        // If we found a vault with this slug, check if it's the current vault
        if (data) {
          const isCurrentVault = vault?.id === data.id;
          setSlugAvailable(isCurrentVault);
        } else {
          setSlugAvailable(true);
        }
      } catch (error) {
        logger.error('VaultDialog', 'Error checking slug:', error);
        setSlugAvailable(null);
      } finally {
        setCheckingSlug(false);
      }
    }, 500);

    return () => {
      if (slugCheckTimeoutRef.current) {
        clearTimeout(slugCheckTimeoutRef.current);
      }
    };
  }, [publicSlug, visibility, vault?.id]);

  const handleScanRelationships = async (force = false) => {
    if (isArchived) return;
    setScanningRelationships(true);
    setRelationshipScanProgress(null);
    let finalProgress: SemanticScholarQueueProgress | null = null;
    try {
      const result = await runVaultRelationshipScan(
        vaultPublications,
        vaultRelations,
        (progress) => {
          finalProgress = progress;
          setRelationshipScanProgress(progress);
        },
        force ? { skipRecentMs: 0 } : undefined,
      );
      setLastScanFailedCount(finalProgress ? finalProgress.failed + finalProgress.rateLimited : 0);
      // Computed against the synchronously-known `relationshipSuggestions` closure
      // value rather than mutated from inside the setState updater below: React
      // doesn't guarantee that updater function runs before this line (it may run
      // during a later render), so reading newCount/hadExistingSuggestions right
      // after dispatching the update was reading stale (always-initial) values.
      const hadExistingSuggestions = relationshipSuggestions.length > 0;
      const existingKeys = new Set(relationshipSuggestions.map(suggestionKey));
      const added = result.suggestions.filter((s) => !existingKeys.has(suggestionKey(s)));
      const newCount = added.length;
      setRelationshipSuggestions((prev) => [...prev, ...added]);
      // Only meaningful to offer bypassing the skip-cache when this scan
      // actually skipped something — a force-rescan (skipRecentMs: 0) can
      // never itself have a nonzero skippedCount, so this self-clears once
      // the user actually forces a check.
      setCanForceRescan(result.skippedCount > 0);
      // A scan can legitimately turn up nothing new because everything eligible
      // was already checked recently (skip-cache) — without this, that looks
      // identical to the scan silently doing nothing.
      if (newCount === 0) {
        if (result.skippedCount > 0) {
          showToast({
            title: 'No new suggestions',
            description: `${result.skippedCount} paper${result.skippedCount === 1 ? '' : 's'} already checked in the last 24 hours — they'll be re-checked automatically after that, or use force_rescan to check them now.`,
            severity: 'info',
            source: relationshipsPanelAnchorRef,
          });
        } else if (hadExistingSuggestions) {
          // Everything this scan found was already sitting in the list below
          // (a rescan re-discovering the same suggestions) — "No relationships
          // found" would flatly contradict the visible, non-empty list.
          showToast({
            title: 'No new relationships found',
            description: "Scanned this vault's papers with a DOI — nothing beyond the suggestions already listed below.",
            severity: 'info',
            source: relationshipsPanelAnchorRef,
          });
        } else {
          showToast({
            title: 'No relationships found',
            description: "Scanned this vault's papers with a DOI and found no citation relationships.",
            severity: 'info',
            source: relationshipsPanelAnchorRef,
          });
        }
      }
    } catch (error) {
      showError('Could not scan for relationships', error instanceof Error ? error.message : 'Unknown error', { source: relationshipsPanelAnchorRef });
    } finally {
      setScanningRelationships(false);
    }
  };

  const handleApproveRelationshipSuggestion = async (suggestion: RelationshipSuggestion) => {
    if (!user || isArchived) return;
    setApprovingRelationshipKey(suggestionKey(suggestion));
    try {
      const { error } = await supabase.from('publication_relations').insert({
        publication_id: suggestion.sourcePublicationId,
        related_publication_id: suggestion.targetPublicationId,
        relation_type: 'cites',
        created_by: user.id,
      });

      if (error) {
        if (error.code === '23505') {
          showError('Already linked', 'These papers are already linked.');
        } else if (error.code === '42501' || error.message?.includes('row-level security')) {
          showError('Permission denied', "You don't have permission to link papers in this vault.");
        } else {
          showError('Could not save relationship', error.message);
        }
        return;
      }

      setRelationshipSuggestions((prev) => prev.filter((s) => suggestionKey(s) !== suggestionKey(suggestion)));
    } finally {
      setApprovingRelationshipKey(null);
    }
  };

  const handleDismissRelationshipSuggestion = (suggestion: RelationshipSuggestion) => {
    setRelationshipSuggestions((prev) => prev.filter((s) => suggestionKey(s) !== suggestionKey(suggestion)));
  };

  // Handle dialog close with unsaved changes check
  const handleDialogClose = useCallback((newOpen: boolean) => {
    if (newOpen) {
      onOpenChange(true);
      return;
    }

    // Dialog wants to close - check for unsaved changes, then pending relationship suggestions
    if (hasUnsavedChanges) {
      setShowUnsavedDialog(true);
    } else if (relationshipSuggestions.length > 0) {
      setShowPendingRelationshipsDialog(true);
    } else {
      onOpenChange(false);
    }
  }, [hasUnsavedChanges, relationshipSuggestions.length, onOpenChange]);

  // Handle discard changes
  const handleDiscardChanges = useCallback(() => {
    setShowUnsavedDialog(false);
    setHasUnsavedChanges(false);
    if (relationshipSuggestions.length > 0) {
      setShowPendingRelationshipsDialog(true);
    } else {
      onOpenChange(false);
    }
  }, [onOpenChange, relationshipSuggestions.length]);

  // Handle save and close
  const handleSaveAndClose = useCallback(async () => {
    if (!name.trim() || !onSave || isArchived) return;

    setSaving(true);
    try {
      await onSave(await buildSavePayload());
      syncSavedValues();
      setShowUnsavedDialog(false);
      if (relationshipSuggestions.length > 0) {
        setShowPendingRelationshipsDialog(true);
      } else {
        onOpenChange(false);
      }
    } catch {
      // Keep dialog open on error
    } finally {
      setSaving(false);
    }
  }, [buildSavePayload, name, onSave, onOpenChange, syncSavedValues, isArchived, relationshipSuggestions.length]);

  const handleSubmit = useCallback(async () => {
    if (!open || saving || !name.trim() || !onSave || isArchived) return;

    setSaving(true);
    try {
      await onSave(await buildSavePayload());
      syncSavedValues();

      if (!vault) {
        onOpenChange(false);
      }
    } catch {
      // Keep the dialog open with the changes; onSave has shown the error.
    } finally {
      setSaving(false);
    }
  }, [buildSavePayload, open, saving, name, onSave, syncSavedValues, vault, onOpenChange, isArchived]);

  useHotkeys(
    'dialog',
    [
      {
        combo: 'Ctrl+s',
        description: 'Save changes',
        handler: (e) => {
          if (!open || !vault || saving || !name.trim() || isArchived) return false;
          e.preventDefault();
          void handleSubmit();
          return true;
        },
        allowInInput: true,
      },
    ],
  );

  const handleFormSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    void handleSubmit();
  }, [handleSubmit]);

  const publicUrl = `${window.location.origin}/public/${publicSlug}`;

  const copyPublicUrl = () => {
    navigator.clipboard.writeText(publicUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    showToast({ title: 'Link copied', source: publicLinkButtonRef });
  };

  const visibilityOptions = [
    { value: 'private' as const, label: 'private', icon: Lock, description: 'only_you_can_access' },
    { value: 'protected' as const, label: 'protected', icon: Users, description: 'shared_with_specific_people' },
    { value: 'public' as const, label: 'public', icon: Globe, description: 'listed_in_the_codex' },
  ];

  return (
    <>
      <UnsavedChangesDialog
        open={showUnsavedDialog}
        onDiscard={handleDiscardChanges}
        onCancel={() => setShowUnsavedDialog(false)}
        onSave={handleSaveAndClose}
        saving={saving}
        title="Unsaved Changes"
        description="You have unsaved changes to this vault. Would you like to save them before closing?"
      />
      <UnsavedChangesDialog
        open={showPendingRelationshipsDialog}
        title="Pending Relationship Suggestions"
        description={`You have ${relationshipSuggestions.length} unreviewed relationship suggestion${relationshipSuggestions.length === 1 ? '' : 's'}. Review them now, or discard?`}
        onDiscard={() => {
          setRelationshipSuggestions([]);
          setShowPendingRelationshipsDialog(false);
          onOpenChange(false);
        }}
        onCancel={() => setShowPendingRelationshipsDialog(false)}
      />
      <Dialog open={open} onOpenChange={handleDialogClose}>
        <DialogContent className="dialog-mobile max-w-[100vw] sm:rounded-2xl sm:h-auto sm:w-[95vw] sm:max-w-3xl border-2 bg-card/95 backdrop-blur-xl sm:max-h-[90vh] overflow-hidden flex flex-col p-0">
        <DialogHeader className="px-6 pt-6 pb-4">
          <div className="flex items-center justify-between gap-3">
            <DialogTitle className="text-xl sm:text-2xl font-bold font-mono">
              {vault ? (
                <span>// vault_<span className="text-gradient">settings</span></span>
              ) : (
                <span>// create_<span className="text-gradient">vault</span></span>
              )}
            </DialogTitle>
            {accessRequests.requests.length > 0 && (
              <button
                type="button"
                onClick={() => accessRequestsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-500/15 border border-purple-400/30 text-purple-400 text-xs font-mono hover:bg-purple-500/25 transition-colors shrink-0"
              >
                <Bell className="w-3 h-3" />
                {accessRequests.requests.length} pending
                <ChevronDown className="w-3 h-3" />
              </button>
            )}
          </div>
        </DialogHeader>

        <form ref={shareFormRef} onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto space-y-5 px-6 pb-6">
          <Tabs
            value={activeTab}
            onValueChange={(value) => {
              if (value === 'sections' && visibility !== 'public') {
                sectionsHintHandleRef.current?.dismiss();
                sectionsHintHandleRef.current = showToast({
                  title: 'vault must be public',
                  description: 'set this vault to public to curate sections',
                  severity: 'info',
                  source: sectionsHintAnchorRef,
                });
                return;
              }
              setActiveTab(value as 'settings' | 'sections' | 'relationships');
            }}
          >
            <div ref={sectionsHintAnchorRef}>
              <TabsList className={`grid h-auto w-full ${!vault ? 'grid-cols-1' : vaultPublications.length > 0 ? 'grid-cols-3' : 'grid-cols-2'} gap-1 rounded-2xl border border-border/70 bg-muted/60 p-1 font-mono dark:border-white/8 dark:bg-[#1a1722]`}>
                <TabsTrigger
                  value="settings"
                  aria-label="Vault settings"
                  className="min-h-10 min-w-0 justify-center gap-2 rounded-xl px-2 text-center text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md sm:min-h-11 sm:px-3 sm:text-sm"
                >
                  <Settings className="w-4 h-4 shrink-0" />
                  <span className="truncate">settings</span>
                </TabsTrigger>
                {vault && (
                  <TabsTrigger
                    value="sections"
                    aria-label="Curated sections"
                    className={cn(
                      "min-h-10 min-w-0 justify-center gap-2 rounded-xl px-2 text-center text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md sm:min-h-11 sm:px-3 sm:text-sm",
                      visibility !== 'public' && "opacity-50"
                    )}
                  >
                    <Layers className="w-4 h-4 shrink-0" />
                    <span className="truncate">sections</span>
                  </TabsTrigger>
                )}
                {vault && vaultPublications.length > 0 && (
                  <TabsTrigger
                    value="relationships"
                    aria-label="Relationship suggestions"
                    className="min-h-10 min-w-0 justify-center gap-2 rounded-xl px-2 text-center text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md sm:min-h-11 sm:px-3 sm:text-sm"
                  >
                    <Link2 className="w-4 h-4 shrink-0" />
                    <span className="truncate">relationships</span>
                  </TabsTrigger>
                )}
              </TabsList>
            </div>
            {vault && (
              <TabsContent value="sections">
                <VaultSectionsPanel
                  vault={vault}
                  onPublicationsChange={onPublicationsChange}
                />
              </TabsContent>
            )}
            {vault && vaultPublications.length > 0 && (
              <TabsContent value="relationships" ref={relationshipsPanelAnchorRef}>
                <VaultRelationshipsPanel
                  suggestions={relationshipSuggestions}
                  scanning={scanningRelationships}
                  progress={relationshipScanProgress}
                  approvingKey={approvingRelationshipKey}
                  canForceRescan={canForceRescan}
                  lastScanFailedCount={lastScanFailedCount}
                  onScan={handleScanRelationships}
                  onApprove={handleApproveRelationshipSuggestion}
                  onDismiss={handleDismissRelationshipSuggestion}
                  disabled={isArchived}
                />
              </TabsContent>
            )}
            <TabsContent value="settings">
          {isArchived && (
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs font-mono text-muted-foreground" data-testid="vault-archived-notice">
              this vault is archived — read-only, cannot be edited
            </div>
          )}

          <fieldset disabled={isArchived} className="contents">
          <div className="space-y-2">
            <Label htmlFor="name" className="font-semibold font-mono">name</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="my_research_project"
              required
              className="font-mono"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="category" className="font-semibold font-mono">category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger>
                <SelectValue placeholder="select_category" />
              </SelectTrigger>
              <SelectContent>
                {VAULT_CATEGORIES.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="description" className="font-semibold font-mono">tagline</Label>
            <Input
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="brief_tagline_for_vault"
              className="font-mono text-sm"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="abstract" className="font-semibold font-mono">abstract</Label>
            <Textarea
              id="abstract"
              value={abstract}
              onChange={(e) => setAbstract(e.target.value)}
              placeholder="describe_contents_and_purpose..."
              rows={3}
              className="font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground font-mono">
              // tagline_and_abstract_both_shown_on_the_codex_when_published
            </p>
          </div>

          <div className="space-y-3">
            <Label className="font-semibold font-mono">color</Label>
            <div className="flex flex-wrap gap-3">
              {VAULT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-8 h-8 rounded-lg transition-all duration-200 shadow-md disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100 ${
                    color === c ? 'ring-2 ring-offset-2 ring-offset-background ring-white scale-110' : 'hover:scale-105'
                  }`}
                  style={{
                    backgroundColor: c,
                    boxShadow: color === c ? `0 0 20px ${c}50` : undefined
                  }}
                />
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <Label className="font-semibold font-mono">visibility</Label>
            <div className="grid grid-cols-3 gap-2">
              {visibilityOptions.map((option) => {
                const Icon = option.icon;
                const isDisabled = isForkedVault && option.value !== 'public';
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => !isDisabled && setVisibility(option.value)}
                    disabled={isDisabled}
                    className={cn(
                      "flex flex-col items-center gap-1.5 p-3 rounded-xl border-2 transition-all duration-200",
                      "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border disabled:hover:text-muted-foreground disabled:pointer-events-none",
                      visibility === option.value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border hover:border-primary/50 text-muted-foreground hover:text-foreground",
                      isDisabled && "cursor-not-allowed opacity-40 hover:border-border hover:text-muted-foreground"
                    )}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="text-xs font-semibold font-mono">{option.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              {isForkedVault
                ? 'forked_vaults_are_always_public'
                : visibilityOptions.find(o => o.value === visibility)?.description}
            </p>
          </div>

          {/* Public URL Section */}
          {visibility === 'public' && (
            <div className="space-y-3 p-4 rounded-xl border-2 border-neon/30 bg-neon/5">
              <Label className="text-xs font-mono text-muted-foreground">public_url_slug</Label>
              <div className="relative">
                <Input
                  value={publicSlug}
                  onChange={(e) => {
                    setPublicSlug(normalizeVaultPublicSlug(e.target.value));
                    setSlugAvailable(null); // Reset while typing
                  }}
                  placeholder="my-research-vault"
                  className={`font-mono text-sm pr-10 ${
                    slugAvailable === false ? 'border-destructive focus-visible:ring-destructive' : 
                    slugAvailable === true ? 'border-neon focus-visible:ring-neon' : ''
                  }`}
                />
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  {checkingSlug ? (
                    <div className="w-4 h-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
                  ) : slugAvailable === true ? (
                    <Check className="w-4 h-4 text-neon" />
                  ) : slugAvailable === false ? (
                    <X className="w-4 h-4 text-destructive" />
                  ) : null}
                </div>
              </div>
              {slugAvailable === false && (
                <p className="text-xs text-destructive font-mono">
                  // slug_already_taken - please choose another
                </p>
              )}
              {slugAvailable === true && publicSlug && (
                <p className="text-xs text-neon font-mono">
                  // slug_available ✨
                </p>
              )}
              <div className="flex items-center gap-2 p-2 rounded-lg bg-background/50 border border-border">
                <Link2 className="w-4 h-4 text-muted-foreground shrink-0" />
                <code className="text-xs text-muted-foreground truncate flex-1">
                  {publicUrl}
                </code>
                <div ref={publicLinkButtonRef} className="flex shrink-0 flex-col gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    onClick={copyPublicUrl}
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-neon" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Sharing and access requests — protected and public vaults */}
          {(visibility === 'protected' || visibility === 'public') && vault && (
            <>
              <VaultShareSection
                shares={sharing.shares}
                adding={sharing.adding}
                searchEnabled={open}
                userId={user?.id}
                onAdd={sharing.add}
                onRemove={(shareId) => void sharing.remove(shareId)}
                onUpdateRole={(shareId, role) => void sharing.updateRole(shareId, role)}
              />
              <VaultAccessRequestsSection
                sectionRef={accessRequestsSectionRef}
                requests={accessRequests.requests}
                roles={accessRequests.roles}
                onRoleChange={accessRequests.setRole}
                selectedId={accessRequests.selectedId}
                onApprove={(request, role) => void accessRequests.approve(request, role)}
                onReject={(request) => void accessRequests.reject(request)}
                onRefresh={() => void accessRequests.refresh()}
              />
            </>
          )}

          {(visibility === 'protected' || visibility === 'public') && !vault && (
            <p className="text-xs text-muted-foreground text-center p-3 rounded-lg bg-muted/30">
              Save the vault first, then add users to share with.
            </p>
          )}

          </fieldset>
            </TabsContent>
          </Tabs>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 pt-3 sm:pt-4 border-t border-border w-full box-border">
            <div className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-3">
              {vault && onDelete && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onDelete(vault)}
                  className="text-destructive hover:text-destructive hover:bg-destructive/10 font-mono w-full sm:w-auto text-xs sm:text-sm h-9 sm:h-10"
                >
                  <Trash2 className="w-3 h-3 mr-1.5" />
                  delete_vault
                </Button>
              )}
              {vault && onArchive && !isArchived && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onArchive(vault)}
                  className="text-muted-foreground hover:text-foreground font-mono w-full sm:w-auto text-xs sm:text-sm h-9 sm:h-10"
                >
                  <Archive className="w-3 h-3 mr-1.5" />
                  archive_vault
                </Button>
              )}
            </div>
            <div className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-3">
              <Button type="button" variant="outline" onClick={() => handleDialogClose(false)} className="font-mono w-full sm:w-auto text-xs sm:text-sm h-9 sm:h-10">
                <X className="w-3 h-3 mr-1.5" />
                cancel
              </Button>
              <Button
                type="submit"
                variant="glow"
                disabled={saving || !name.trim() || !onSave || isArchived}
                className="font-mono w-full sm:w-auto text-xs sm:text-sm h-9 sm:h-10"
              >
                {saving ? (
                  'saving...'
                ) : vault ? (
                  <><Save className="w-3 h-3 mr-1.5" />save_changes</>
                ) : (
                  <><Plus className="w-3 h-3 mr-1.5" />create_vault</>
                )}
                {vault && (
                  <KbdHint shortcut="Ctrl+S" className="ml-1.5 hidden sm:inline-flex [&_kbd]:bg-white/20 [&_kbd]:border-white/30 [&_kbd]:text-primary-foreground [&_kbd]:shadow-none" size="sm" />
                )}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    </>
  );
}
