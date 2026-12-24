import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageLoadingShell } from '@/components/layout/PageLoadingShell';
import { useNavigate } from 'react-router-dom';
import { useInbox } from '@/hooks/useInbox';
import { useLibraryScope } from '@/hooks/useLibraryScope';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { supabase } from '@/integrations/supabase/client';
import { fetchMatchCandidates, fetchPaperTitles } from '@/lib/libraryPaging';
import { useVaultLifecycle } from '@/hooks/useVaultLifecycle';
import { duplicateColumns, duplicateIdOf, findDuplicateForItem } from '@/lib/inboxDedup';
import { suggestVaultForItem, suggestTagsForItem } from '@/lib/inboxSuggestions';
import { InboxCaptureForm } from '@/components/inbox/InboxCaptureForm';
import { InboxQueue } from '@/components/inbox/InboxQueue';
import { handleError, showError } from '@/lib/toast';
import { SidebarDndBoundary } from '@/components/layout/SidebarDndBoundary';
import { MobileMenuButton } from '@/components/layout/MobileMenuButton';
import { ProfileDialog } from '@/components/profile/ProfileDialog';
import { VaultDialog } from '@/components/vaults/VaultDialog';
import { Inbox as InboxIcon, AlertCircle, Compass } from 'lucide-react';
import type { Vault } from '@/types/database';

export function Inbox() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { profile, refetch: refetchProfile } = useProfile();
  const { ownedVaults, sharedVaults, sharedVaultRoles, tags, loading: scopeLoading } = useLibraryScope();
  const { items, acceptItem, rejectItem, mergeItem, postponeItem, updateItemHints, refresh } = useInbox();
  const [duplicateTitles, setDuplicateTitles] = useState<Record<string, string>>({});
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false);
  const [isVaultDialogOpen, setIsVaultDialogOpen] = useState(false);
  const [editingVault, setEditingVault] = useState<Vault | null>(null);

  useEffect(() => {
    if (!authLoading && !user) navigate('/');
  }, [user, authLoading, navigate]);

  // Filing a paper requires write access, so a viewer-only shared vault isn't
  // offered: accepting into it would be refused. Also used for the suggestion
  // effect below, so a suggestion never points at a vault the user couldn't
  // actually file into.
  const fileableVaults = useMemo(
    () => [...ownedVaults, ...sharedVaults.filter((v) => sharedVaultRoles[v.id] !== 'viewer')],
    [ownedVaults, sharedVaults, sharedVaultRoles],
  );

  const { updateVault } = useVaultLifecycle();
  // Throws on failure, after a toast, so VaultDialog stays open.
  const handleSaveVault = async (data: Partial<Vault>) => {
    if (!editingVault) return;
    return updateVault(editingVault.id, data);
  };

  // Score each not-yet-scored item, once the vaults it could be filed into are known.
  //
  // "Already scored" can't be read back from suggested_vault_id/
  // duplicate_of_publication_id being non-null -- a legitimate "no match
  // found" result leaves both null, indistinguishable from "never scored".
  // Without a separate marker, updateItemHints's own write changes `items`'
  // reference, which re-triggers this effect, which finds the same
  // apparently-unscored item and writes the same null hints again --
  // an infinite loop (and, in the browser, a pegged render loop that made
  // every button/keybind on the page appear completely unresponsive).
  //
  // The library isn't loaded for this (#295): the server finds each item's candidates, papers
  // sharing its DOI, a title word or an author (library_match_candidates), and the same scoring
  // runs over those. Items arriving together are looked up in one call.
  const scoredItemIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (scopeLoading) return;
    const fresh = items.filter((item) => !scoredItemIdsRef.current.has(item.id));
    if (fresh.length === 0) return;
    fresh.forEach((item) => scoredItemIdsRef.current.add(item.id));

    // A duplicate found in an earlier session persists on the item
    // (duplicate_of_publication_id), but duplicateTitles is local-only
    // state that starts empty on every fresh mount -- without
    // repopulating it here too, the duplicate banner and "m" merge
    // action silently become unavailable for this item after a reload.
    const scored = fresh.filter((item) => item.suggested_vault_id !== null || duplicateIdOf(item) !== null);
    const knownDuplicates = scored.filter((item) => duplicateIdOf(item));
    if (knownDuplicates.length > 0) {
      fetchPaperTitles(supabase, knownDuplicates.map((item) => duplicateIdOf(item)!)).then((titles) => {
        setDuplicateTitles((prev) => ({
          ...prev,
          ...Object.fromEntries(knownDuplicates.flatMap((item) => {
            const title = titles[duplicateIdOf(item)!];
            return title ? [[item.id, title]] : [];
          })),
        }));
      }, () => { /* the banner is a hint: without the title it stays hidden */ });
    }

    const toScore = fresh.filter((item) => !scored.includes(item));
    if (toScore.length === 0) return;
    fetchMatchCandidates(supabase, toScore.map((item) => ({
      key: item.id, title: item.parsed_fields.title, authors: item.parsed_fields.authors, doi: item.parsed_fields.doi,
    }))).then(({ candidatesFor, vaultsMap, tagsMap, isVaultCopy }) => {
      toScore.forEach((item) => {
        const candidates = candidatesFor(item.id);
        const duplicate = findDuplicateForItem(item.parsed_fields, candidates);
        const suggestedVaultId = suggestVaultForItem(item.parsed_fields, candidates, fileableVaults, vaultsMap);
        const suggestedTagIds = suggestTagsForItem(item.parsed_fields, suggestedVaultId, candidates, vaultsMap, tagsMap, tags);
        if (duplicate) setDuplicateTitles((prev) => ({ ...prev, [item.id]: duplicate.title }));
        // A copy with no library record goes in its own column: the other references library records only.
        updateItemHints(item.id, {
          ...duplicateColumns(duplicate?.id ?? null, duplicate ? isVaultCopy(duplicate.id) : false),
          suggested_vault_id: suggestedVaultId,
          suggested_tag_ids: suggestedTagIds,
        }).catch((err) => handleError(err, 'saving the inbox suggestions'));
      });
    }, (err) => {
      // Not scored: the next change to the queue tries again.
      toScore.forEach((item) => scoredItemIdsRef.current.delete(item.id));
      handleError(err, 'checking the inbox for duplicates');
    });
  }, [items, scopeLoading, fileableVaults, tags, updateItemHints]);

  // useCallback here matters beyond the usual perf reasoning: InboxQueue
  // registers these as keyboard-shortcut handlers ('a'/'x'/'m'/'s') via
  // useHotkeys, whose dependency array doesn't include these callback props.
  // A new inline function on every render would get captured once and then
  // go stale, so the accept/reject/merge/postpone hotkeys must receive
  // referentially-stable callbacks.
  //
  // Accepting is one call: it files the paper, its vault copy and tag links, and
  // marks the item accepted, or does none of it (#225). The database links only the target
  // vault's tags and the user's own tags, so a leftover selection of another
  // vault's tag is dropped there.
  const handleAccept = useCallback(async (id: string, vaultId: string, tagIds: string[]) => {
    try {
      await acceptItem(id, vaultId, tagIds);
    } catch (error) {
      showError('Could not file paper into vault', (error as { message?: string } | null)?.message || 'Unknown error');
      return;
    }
  }, [acceptItem]);

  const handleReject = useCallback((id: string) => { rejectItem(id); }, [rejectItem]);
  const handleMerge = useCallback((id: string) => { mergeItem(id); }, [mergeItem]);
  const handlePostpone = useCallback((id: string) => { postponeItem(id); }, [postponeItem]);
  const handleCreated = useCallback(() => { refresh(); }, [refresh]);

  // duplicateTitles is never pruned as items leave the queue (accept/reject/
  // merge/postpone all just filter `items`), so counting its keys directly
  // would keep inflating this stat for the rest of the page session --
  // count only entries whose item is still actually pending.
  const duplicateCount = items.filter((item) => duplicateTitles[item.id]).length;
  const readyToFileCount = items.filter((item) => item.suggested_vault_id !== null).length;

  if (authLoading) {
    return <PageLoadingShell message="loading_inbox" />;
  }

  if (!user) {
    return null;
  }

  return (
    <div className="flex min-h-screen bg-background">
      <SidebarDndBoundary
        vaults={ownedVaults}
        sharedVaults={sharedVaults}
        selectedVaultId={null}
        onSelectVault={(vaultId) => (vaultId ? navigate(`/vault/${vaultId}`) : navigate('/dashboard'))}
        onCreateVault={() => navigate('/dashboard?createVault=1')}
        isMobileOpen={isMobileSidebarOpen}
        onMobileClose={() => setIsMobileSidebarOpen(false)}
        profile={profile}
        onEditProfile={() => setIsProfileDialogOpen(true)}
        onEditVault={(vault) => {
          setEditingVault(vault);
          setIsVaultDialogOpen(true);
        }}
      />
      <main className="flex-1 lg:pl-72 min-w-0 flex flex-col min-h-screen">
        {!isMobileSidebarOpen && (
          <MobileMenuButton onClick={() => setIsMobileSidebarOpen(true)} className="absolute top-2 left-2 z-10 sm:top-4 sm:left-4" />
        )}

        {/* Overview header -- explains what the inbox is for (not obvious to
            everyone) and surfaces at-a-glance stats on what needs triage,
            same spirit as TheCodex's hero but scaled down for a utility page. */}
        <div className="w-full border-b border-border bg-gradient-to-b from-primary/10 to-background">
          <div className="px-4 lg:px-8 py-4 sm:py-14 text-center">
            <div className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 border border-primary/20 mb-4">
              <InboxIcon className="w-3.5 h-3.5 text-primary" />
              <span className="text-xs font-medium text-primary font-mono">staging_area</span>
            </div>
            <h1 className="px-9 sm:px-0 text-xl sm:text-4xl font-bold mb-2 sm:mb-3 font-mono [overflow-wrap:anywhere]">
              <span className="text-gradient">inbox</span>
            </h1>
            <p className="text-muted-foreground font-mono text-sm sm:text-base max-w-2xl mx-auto mb-3 sm:mb-6">
              <span className="sm:hidden">// save papers now, file them later</span>
              <span className="hidden sm:inline">// capture a paper before you know where it belongs, then triage it here — pick a vault, add tags, and file it (or reject/merge if it turns out to be a duplicate).</span>
            </p>
            <div className="flex flex-wrap justify-center gap-2 sm:gap-4 text-xs sm:text-sm font-mono">
              <span className="inline-flex items-center gap-1.5">
                <InboxIcon className="w-3.5 h-3.5 text-primary" />
                <strong>{items.length}</strong> pending
              </span>
              <span className="inline-flex items-center gap-1.5 text-neon-orange">
                <AlertCircle className="w-3.5 h-3.5" />
                <strong>{duplicateCount}</strong> possible duplicate{duplicateCount === 1 ? '' : 's'}
              </span>
              <span className="inline-flex items-center gap-1.5 text-neon-green">
                <Compass className="w-3.5 h-3.5" />
                <strong>{readyToFileCount}</strong> ready to file
              </span>
            </div>
          </div>
        </div>

        <div className="max-w-4xl w-full mx-auto p-4 sm:p-6 space-y-6">
          <InboxCaptureForm onCreated={handleCreated} />
          <InboxQueue
            items={items}
            duplicateTitles={duplicateTitles}
            vaults={fileableVaults}
            tags={tags}
            onAccept={handleAccept}
            onReject={handleReject}
            onMerge={handleMerge}
            onPostpone={handlePostpone}
          />
        </div>
      </main>

      <ProfileDialog
        open={isProfileDialogOpen}
        onOpenChange={(open) => {
          setIsProfileDialogOpen(open);
          if (!open) {
            void refetchProfile();
          }
        }}
      />

      <VaultDialog
        open={isVaultDialogOpen}
        onOpenChange={setIsVaultDialogOpen}
        vault={editingVault}
        onSave={handleSaveVault}
        onUpdate={() => {}}
      />
    </div>
  );
}
