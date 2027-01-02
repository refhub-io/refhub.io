// The sidebar folded to icons (desktop): every place in it still reachable by name, counts kept,
// vaults one click away, and the full sidebar back with one button. Phones keep the full menu.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { DndContext } from '@dnd-kit/core';
import { describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import type { Vault } from '@/types/database';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'alex@example.com' }, signOut: vi.fn() }) }));
vi.mock('@/hooks/useVaults', () => ({ useVaults: () => ({ loading: false }) }));
vi.mock('@/hooks/useVaultFavorites', () => ({ useVaultFavorites: () => ({ favoriteVaults: [] }) }));
vi.mock('@/hooks/useInbox', () => ({ useInbox: () => ({ items: [{ id: 'i1' }, { id: 'i2' }] }) }));
vi.mock('@/hooks/useNotifications', () => ({ useNotifications: () => ({ unreadCount: 3 }) }));
vi.mock('@/hooks/useVaultFavoritesOrder', () => ({ useVaultFavoritesOrder: () => ({ orderFavorites: (v: Vault[]) => v, reorder: vi.fn() }) }));
vi.mock('@/contexts/WhatsNewContext', () => ({ useWhatsNew: () => ({ hasUnseen: false, openDialog: vi.fn() }) }));
vi.mock('./ThemeToggle', () => ({ ThemeToggle: () => <button type="button">theme</button> }));
vi.mock('@/components/ui/KeyboardHelpOverlay', () => ({ KeyboardShortcutsButton: () => <button type="button">keyboard shortcuts</button> }));
vi.mock('./BugReportButton', () => ({ BugReportButton: () => null }));

import { Sidebar } from './Sidebar';
import { KeyboardProvider } from '@/contexts/KeyboardContext';
import { TooltipProvider } from '@/components/ui/tooltip';

const vault = (id: string, name: string, color: string) => ({ id, name, color, visibility: 'private', archived_at: null }) as unknown as Vault;
const vaults = [vault('v1', 'efficient inference', '#ec4899'), vault('v2', 'optimization', '#22c55e')];

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderSidebar(props: Partial<ComponentProps<typeof Sidebar>> = {}) {
  const handlers = { onToggleCollapsed: vi.fn(), onCreateVault: vi.fn(), onEditProfile: vi.fn(), onMobileClose: vi.fn() };
  const tree = (more: Partial<ComponentProps<typeof Sidebar>>) => (
    <KeyboardProvider>
      <TooltipProvider>
        <MemoryRouter initialEntries={['/dashboard']}>
          <DndContext>
            <Sidebar vaults={vaults} selectedVaultId={null} onSelectVault={vi.fn()} isMobileOpen={false} {...handlers} {...more} />
          </DndContext>
          <Routes><Route path="*" element={<Where />} /></Routes>
        </MemoryRouter>
      </TooltipProvider>
    </KeyboardProvider>
  );
  const view = render(tree(props));
  return Object.assign(handlers, { rerender: (more: Partial<ComponentProps<typeof Sidebar>>) => view.rerender(tree({ ...props, ...more })) });
}

describe('Sidebar folded to icons', () => {
  it('open: a button folds it', () => {
    const { onToggleCollapsed } = renderSidebar({ collapsed: false });
    expect(screen.getByText('smart_collections')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'fold the sidebar' }));
    expect(onToggleCollapsed).toHaveBeenCalledTimes(1);
  });

  it('folded: icons only, each named, with the counts; a button opens it again', () => {
    const { onToggleCollapsed } = renderSidebar({ collapsed: true });
    const rail = screen.getByRole('navigation', { name: 'workspace' });
    expect(rail.closest('aside')!.className).toContain('w-20');
    expect(within(rail).queryByText('smart_collections')).toBeNull();
    for (const name of ['inbox', 'bibbi', 'activity', 'the_library', 'smart_collections', 'the_codex', 'researchers']) {
      expect(within(rail).getByRole('link', { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    }
    expect(within(rail).getByRole('link', { name: /^inbox/ })).toHaveTextContent('2');
    expect(within(rail).getByRole('link', { name: /^activity/ })).toHaveTextContent('3');
    fireEvent.click(screen.getByRole('button', { name: 'open the sidebar' }));
    expect(onToggleCollapsed).toHaveBeenCalledTimes(1);
  });

  it('folded: vaults are their colour, one click away, and new_vault is still there', () => {
    const { onCreateVault } = renderSidebar({ collapsed: true });
    fireEvent.click(screen.getByRole('link', { name: /^efficient inference/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/vault/v1');
    fireEvent.click(screen.getByRole('button', { name: 'new_vault' }));
    expect(onCreateVault).toHaveBeenCalledTimes(1);
  });

  it('folded: you, the theme, shortcuts, whats_new and sign_out stay at the bottom', () => {
    const { onEditProfile } = renderSidebar({ collapsed: true });
    fireEvent.click(screen.getByRole('button', { name: 'edit profile' }));
    expect(onEditProfile).toHaveBeenCalledTimes(1);
    for (const name of ['theme', 'keyboard shortcuts', 'whats_new', 'sign_out']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('folding glides: the full sidebar narrows out of view first, then the icons come in', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = renderSidebar({ collapsed: false });
      rerender({ collapsed: true });
      const aside = document.querySelector('aside')!;
      expect(aside.className).toContain('w-20');
      expect(screen.queryByRole('button', { name: 'open the sidebar' })).toBeNull();
      act(() => { vi.advanceTimersByTime(400); });
      expect(screen.getByRole('button', { name: 'open the sidebar' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('unfolding shows the full sidebar at once, revealed as it widens', () => {
    const { rerender } = renderSidebar({ collapsed: true });
    rerender({ collapsed: false });
    expect(screen.getByRole('button', { name: 'fold the sidebar' })).toBeInTheDocument();
    expect(document.querySelector('aside')!.className).toContain('w-72');
  });

  it('phones keep the full menu, folded or not', () => {
    renderSidebar({ collapsed: true, isMobileOpen: true });
    expect(screen.getByText('smart_collections')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'open the sidebar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'fold the sidebar' })).toBeNull();
  });
});
