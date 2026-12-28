import { useState, useCallback, useRef } from 'react';
import { Vault, VAULT_CATEGORIES, Publication } from '@/types/database';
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
import { useVaultRelationshipScan } from '@/hooks/useVaultRelationshipScan';
import { useVaultSettingsForm, VAULT_COLORS } from '@/hooks/useVaultSettingsForm';
import { VaultVisibilityPicker } from './VaultVisibilityPicker';
import { VaultPublicLinkField } from './VaultPublicLinkField';
import { useHotkeys, useDialogKeyboardContext } from '@/hooks/useKeyboardNavigation';
import { Trash2, Link2, X, Save, Plus, Bell, ChevronDown, Archive, Settings, Layers } from 'lucide-react';
import { cn } from '@/lib/utils';
import { VaultBibbiSwitch } from './VaultBibbiSwitch';
import { showToast } from '@/lib/toast';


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
  // The settings form: its fields, the public slug and its check, and whether anything is unsaved.
  const {
    name, setName, description, setDescription, color, setColor, category, setCategory, abstract, setAbstract,
    visibility, setVisibility, publicSlug, setPublicSlug, slugAvailable, checkingSlug, bibbiAllowed, setBibbiAllowed,
    isForkedVault, hasUnsavedChanges, buildSavePayload, markSaved, discardChanges,
  } = useVaultSettingsForm(vault, open);
  const [saving, setSaving] = useState(false);

  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [showPendingRelationshipsDialog, setShowPendingRelationshipsDialog] = useState(false);
  // The relationships tab: citation relationships between the vault's own papers.
  const relationScan = useVaultRelationshipScan({
    vaultId: vault?.id ?? null, open, userId: user?.id, readOnly: !!vault?.archived_at, toastSource: relationshipsPanelAnchorRef,
  });
  const isArchived = !!vault?.archived_at;
  const accessRequestsSectionRef = useRef<HTMLDivElement | null>(null);

  useDialogKeyboardContext(open, 'dialog');





  const handleDialogClose = useCallback((newOpen: boolean) => {
    if (newOpen) {
      onOpenChange(true);
      return;
    }

    // Dialog wants to close - check for unsaved changes, then pending relationship suggestions
    if (hasUnsavedChanges) {
      setShowUnsavedDialog(true);
    } else if (relationScan.suggestions.length > 0) {
      setShowPendingRelationshipsDialog(true);
    } else {
      onOpenChange(false);
    }
  }, [hasUnsavedChanges, relationScan.suggestions.length, onOpenChange]);

  // Handle discard changes
  const handleDiscardChanges = useCallback(() => {
    setShowUnsavedDialog(false);
    discardChanges();
    if (relationScan.suggestions.length > 0) {
      setShowPendingRelationshipsDialog(true);
    } else {
      onOpenChange(false);
    }
  }, [onOpenChange, relationScan.suggestions.length, discardChanges]);

  // Handle save and close
  const handleSaveAndClose = useCallback(async () => {
    if (!name.trim() || !onSave || isArchived) return;

    setSaving(true);
    try {
      await onSave(await buildSavePayload());
      markSaved();
      setShowUnsavedDialog(false);
      if (relationScan.suggestions.length > 0) {
        setShowPendingRelationshipsDialog(true);
      } else {
        onOpenChange(false);
      }
    } catch {
      // Keep dialog open on error
    } finally {
      setSaving(false);
    }
  }, [buildSavePayload, name, onSave, onOpenChange, markSaved, isArchived, relationScan.suggestions.length]);

  const handleSubmit = useCallback(async () => {
    if (!open || saving || !name.trim() || !onSave || isArchived) return;

    setSaving(true);
    try {
      await onSave(await buildSavePayload());
      markSaved();

      if (!vault) {
        onOpenChange(false);
      }
    } catch {
      // Keep the dialog open with the changes; onSave has shown the error.
    } finally {
      setSaving(false);
    }
  }, [buildSavePayload, open, saving, name, onSave, markSaved, vault, onOpenChange, isArchived]);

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


  return (
    <>
      <UnsavedChangesDialog
        open={showUnsavedDialog}
        onDiscard={handleDiscardChanges}
        onCancel={() => setShowUnsavedDialog(false)}
        onSave={handleSaveAndClose}
        saving={saving}
        title="unsaved changes"
        description="You have unsaved changes to this vault. Would you like to save them before closing?"
      />
      <UnsavedChangesDialog
        open={showPendingRelationshipsDialog}
        title="pending relationship suggestions"
        description={`You have ${relationScan.suggestions.length} unreviewed relationship suggestion${relationScan.suggestions.length === 1 ? '' : 's'}. Review them now, or discard?`}
        onDiscard={() => {
          relationScan.clear();
          setShowPendingRelationshipsDialog(false);
          onOpenChange(false);
        }}
        onCancel={() => setShowPendingRelationshipsDialog(false)}
      />
      <Dialog open={open} onOpenChange={handleDialogClose}>
        <DialogContent
          // opens on the name (what you'd edit), not on the tab panel, whose focus ring boxed the whole form
          onOpenAutoFocus={(e) => { e.preventDefault(); document.getElementById('name')?.focus(); }}
          className="dialog-mobile max-w-[100vw] sm:rounded-2xl sm:h-auto sm:w-[95vw] sm:max-w-3xl border-2 bg-card/95 backdrop-blur-xl sm:max-h-[90vh] overflow-hidden flex flex-col p-0"
        >
        <DialogHeader className="px-6 pt-6 pb-4">
          <div className="flex items-center justify-between gap-3 sm:pr-6">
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
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/15 border border-primary/30 text-primary text-xs font-mono hover:bg-primary/25 transition-colors shrink-0"
              >
                <Bell className="w-3 h-3" />
                {accessRequests.requests.length} pending
                <ChevronDown className="w-3 h-3" />
              </button>
            )}
          </div>
        </DialogHeader>

        {/* relative: the selects' hidden native inputs are absolutely positioned. Placed against the dialog
            instead, they made its frame scrollable, and jumping to a request scrolled the header away. */}
        <form ref={shareFormRef} onSubmit={handleFormSubmit} className="relative flex-1 overflow-y-auto space-y-5 px-6 pb-6">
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
              <TabsList className={`grid h-auto w-full ${!vault ? 'grid-cols-1' : relationScan.publications.length > 0 ? 'grid-cols-3' : 'grid-cols-2'} gap-1 p-1 font-mono`}>
                <TabsTrigger
                  value="settings"
                  aria-label="Vault settings"
                  className="min-h-10 min-w-0 justify-center gap-2 px-2 text-center text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md sm:min-h-11 sm:px-3 sm:text-sm"
                >
                  <Settings className="w-4 h-4 shrink-0" />
                  <span className="truncate">settings</span>
                </TabsTrigger>
                {vault && (
                  <TabsTrigger
                    value="sections"
                    aria-label="Curated sections"
                    className={cn(
                      "min-h-10 min-w-0 justify-center gap-2 px-2 text-center text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md sm:min-h-11 sm:px-3 sm:text-sm",
                      visibility !== 'public' && "opacity-50"
                    )}
                  >
                    <Layers className="w-4 h-4 shrink-0" />
                    <span className="truncate">sections</span>
                  </TabsTrigger>
                )}
                {vault && relationScan.publications.length > 0 && (
                  <TabsTrigger
                    value="relationships"
                    aria-label="Relationship suggestions"
                    className="min-h-10 min-w-0 justify-center gap-2 px-2 text-center text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md sm:min-h-11 sm:px-3 sm:text-sm"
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
            {vault && relationScan.publications.length > 0 && (
              <TabsContent value="relationships" ref={relationshipsPanelAnchorRef}>
                <VaultRelationshipsPanel
                  suggestions={relationScan.suggestions}
                  scanning={relationScan.scanning}
                  progress={relationScan.progress}
                  approvingKey={relationScan.approvingKey}
                  canForceRescan={relationScan.canForceRescan}
                  lastScanFailedCount={relationScan.lastScanFailedCount}
                  onScan={relationScan.scan}
                  onApprove={relationScan.approve}
                  onDismiss={relationScan.dismiss}
                  disabled={isArchived}
                />
              </TabsContent>
            )}
            <TabsContent value="settings">
          {isArchived && (
            <div className="mb-5 rounded-lg border border-border bg-muted/40 p-3 text-xs font-mono text-muted-foreground" data-testid="vault-archived-notice">
              this vault is archived — read-only, cannot be edited
            </div>
          )}

          <fieldset disabled={isArchived} className="contents space-y-5">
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
            <p className="text-xs text-muted-foreground font-mono [overflow-wrap:anywhere]">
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

          <VaultVisibilityPicker value={visibility} onChange={setVisibility} isForkedVault={isForkedVault} />

          {/* Public URL Section */}
          {visibility === 'public' && (
            <VaultPublicLinkField slug={publicSlug} onSlugChange={setPublicSlug} available={slugAvailable} checking={checkingSlug} />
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
              {/* only the owner decides whether members may use bibbi here (refhub.io#447) */}
              {vault.user_id === user?.id && (
                <VaultBibbiSwitch checked={bibbiAllowed} onCheckedChange={setBibbiAllowed} disabled={isArchived} />
              )}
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
