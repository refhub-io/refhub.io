// The desktop sidebar folded to icons: the same places, counts and vaults as the full one, each
// named on hover and to screen readers. Built from what Sidebar already worked out, so the two
// can't disagree about what's there.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { LogOut, PanelLeftOpen, Plus, Sparkles } from 'lucide-react';
import type { Vault } from '@/types/database';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { SortableVaultRow } from '@/components/dnd/SortableVaultRow';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { ThemeToggle } from './ThemeToggle';
import { KeyboardShortcutsButton } from '@/components/ui/KeyboardHelpOverlay';
import { badgeText, type SidebarNavItem } from './sidebarNav';


interface SidebarRailProps {
  navItems: SidebarNavItem[];
  ownedVaults: Vault[];
  sharedVaults: Vault[];
  favoriteVaults: Vault[];
  activeVaultId: string | null;
  droppableVaultIds?: Set<string>;
  isDraggingPublication: boolean;
  favoriteHref: (vault: Vault) => string;
  onCreateVault: () => void;
  onToggle: () => void;
  toggleShortcut: string;
  profile: { name: string; handle?: string; seed: string; avatarUrl?: string | null };
  onEditProfile?: () => void;
  onWhatsNew: () => void;
  hasUnseenNews: boolean;
  onSignOut: () => void;
}

function Tip({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right" className="font-mono text-xs">{label}</TooltipContent>
    </Tooltip>
  );
}

const iconButton = 'relative flex size-10 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground';

function VaultSquare({ vault, active, highlight, index }: { vault: Vault; active: boolean; highlight: boolean; index?: number }) {
  return (
    <span className={cn('flex size-10 items-center justify-center rounded-xl border-2 transition-colors', active ? 'border-primary bg-primary/10' : 'border-transparent hover:bg-sidebar-accent/50', highlight && 'border-primary bg-primary/10')}>
      <span className="size-4 rounded-md shadow-sm" style={{ backgroundColor: vault.color || '#6366f1' }} />
      {index !== undefined && index < 9 && <span className="sr-only">{`, ${index + 1}`}</span>}
    </span>
  );
}

function VaultTip({ vault, index }: { vault: Vault; index?: number }) {
  return (
    <span className="flex items-center gap-2">
      {vault.name}
      {index !== undefined && index < 9 && <kbd className="rounded border border-border/60 px-1 text-[10px]">{index + 1}</kbd>}
    </span>
  );
}

export function SidebarRail(props: SidebarRailProps) {
  const { navItems, ownedVaults, sharedVaults, favoriteVaults, activeVaultId, droppableVaultIds, isDraggingPublication } = props;
  const ownedIds = ownedVaults.map((v) => v.id);
  const sharedIds = sharedVaults.map((v) => v.id);

  return (
    <>
      <div className="flex justify-center border-b border-sidebar-border p-3 lg:py-[1.3rem]">
        <Tip label={<span className="flex items-center gap-2">open the sidebar <kbd className="rounded border border-border/60 px-1 text-[10px]">{props.toggleShortcut}</kbd></span>}>
          <button type="button" aria-label="open the sidebar" onClick={props.onToggle} className={iconButton}>
            <PanelLeftOpen className="size-[18px]" />
          </button>
        </Tip>
      </div>

      <nav aria-label="workspace" className="flex flex-1 flex-col items-center gap-2 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable_both-edges] scrollbar-thin px-2 py-3 min-h-0 [&>*]:shrink-0">
        {/* Items keep their size and the rail scrolls, rather than squeezing icons together. */}
        {navItems.map((item) => (
          <Tip key={item.to} label={item.label}>
            <Link
              to={item.to}
              onClick={item.onClick}
              aria-label={item.badge ? `${item.label} (${item.badge})` : item.label}
              aria-current={item.active ? 'page' : undefined}
              data-onboarding-target={item.onboardingTarget}
              className={cn(iconButton, 'aria-[current=page]:bg-sidebar-primary aria-[current=page]:text-sidebar-primary-foreground')}
            >
              {item.icon}
              {item.badge ? (
                <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[9px] font-bold text-background">
                  {badgeText(item.badge)}
                </span>
              ) : null}
            </Link>
          </Tip>
        ))}

        <div role="separator" className="my-1 h-px w-8 bg-sidebar-border" />
        <div role="group" aria-label="my vaults" className="flex flex-col items-center gap-1.5">
          <SortableContext items={ownedIds} strategy={verticalListSortingStrategy}>
            {ownedVaults.map((vault, index) => (
              <SortableVaultRow key={vault.id} vaultId={vault.id}>
                {({ ref, style, isOver }) => (
                  <div ref={ref} style={style}>
                    <Tip label={<VaultTip vault={vault} index={index} />}>
                      <Link to={`/vault/${vault.id}`} aria-label={vault.name} className="block rounded-xl">
                        <VaultSquare vault={vault} index={index} active={activeVaultId === vault.id} highlight={isOver && isDraggingPublication} />
                      </Link>
                    </Tip>
                  </div>
                )}
              </SortableVaultRow>
            ))}
          </SortableContext>
          <Tip label="new_vault">
            <button type="button" aria-label="new_vault" onClick={props.onCreateVault} className={cn(iconButton, 'border-2 border-dashed border-sidebar-border hover:border-sidebar-primary/50 hover:text-sidebar-primary')}>
              <Plus className="size-4" />
            </button>
          </Tip>
        </div>

        {sharedVaults.length > 0 && (
          <>
            <div role="separator" className="my-1 h-px w-8 bg-sidebar-border" />
            <div role="group" aria-label="shared" className="flex flex-col items-center gap-1.5">
              <SortableContext items={sharedIds} strategy={verticalListSortingStrategy}>
                {sharedVaults.map((vault) => (
                  <SortableVaultRow key={vault.id} vaultId={vault.id} dragType="shared">
                    {({ ref, style, isOver }) => (
                      <div ref={ref} style={style}>
                        <Tip label={`${vault.name} (shared)`}>
                          <Link to={`/vault/${vault.id}`} aria-label={`${vault.name} (shared)`} className="block rounded-xl">
                            <VaultSquare vault={vault} active={activeVaultId === vault.id} highlight={isOver && isDraggingPublication && Boolean(droppableVaultIds?.has(vault.id))} />
                          </Link>
                        </Tip>
                      </div>
                    )}
                  </SortableVaultRow>
                ))}
              </SortableContext>
            </div>
          </>
        )}

        {favoriteVaults.length > 0 && (
          <>
            <div role="separator" className="my-1 h-px w-8 bg-sidebar-border" />
            <div role="group" aria-label="favorites" className="flex flex-col items-center gap-1.5">
              {favoriteVaults.map((vault) => (
                <Tip key={vault.id} label={`${vault.name} (favorite)`}>
                  <Link to={props.favoriteHref(vault)} aria-label={`${vault.name} (favorite)`} className="block rounded-xl">
                    <VaultSquare vault={vault} active={false} highlight={false} />
                  </Link>
                </Tip>
              ))}
            </div>
          </>
        )}
      </nav>

      <div className="flex shrink-0 flex-col items-center gap-2 border-t-2 border-sidebar-border px-2 py-3 [&>button]:size-10">
        <Tip label={<span>{props.profile.name}{props.profile.handle ? <span className="block text-muted-foreground">{props.profile.handle}</span> : null}</span>}>
          <button type="button" aria-label="edit profile" onClick={props.onEditProfile} className="rounded-full">
            <ProfileAvatar name={props.profile.seed} avatarUrl={props.profile.avatarUrl} size={32} />
          </button>
        </Tip>
        <ThemeToggle />
        <KeyboardShortcutsButton />
        <Tip label="whats_new()">
          <button type="button" aria-label="whats_new" onClick={props.onWhatsNew} className={iconButton}>
            <Sparkles className="size-4" />
            {props.hasUnseenNews && <span aria-hidden="true" className="absolute right-2 top-2 size-2 rounded-full bg-primary" />}
          </button>
        </Tip>
        <Tip label="sign_out()">
          <button type="button" aria-label="sign_out" onClick={props.onSignOut} className={iconButton}>
            <LogOut className="size-4" />
          </button>
        </Tip>
      </div>
    </>
  );
}
