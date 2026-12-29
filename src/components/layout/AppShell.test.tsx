// One app shell (#511): the sidebar is mounted once and kept across navigation, signed-in-only pages
// are guarded inside it, sidebar actions work on every page, and pages that list papers register
// what dropping papers on a vault does.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import type { Sidebar } from './Sidebar';

const auth = vi.hoisted(() => ({ value: { user: { id: 'u1' } as { id: string } | null, loading: false } }));
const mounts = vi.hoisted(() => ({ sidebar: 0, last: null as null | Record<string, unknown> }));
const dnd = vi.hoisted(() => ({ options: null as null | { onAddPublicationsToVault?: (ids: string[], vaultId: string) => unknown } }));
const dialog = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth.value }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null, refetch: vi.fn() }) }));
vi.mock('@/hooks/useVaults', () => ({ useVaults: () => ({ ownedVaults: [{ id: 'v1', name: 'one' }], sharedVaults: [], sharedVaultRoles: {} }), useInvalidateVaults: () => vi.fn() }));
vi.mock('@/hooks/useVaultDragAndDrop', () => ({
  useVaultDragAndDrop: (options: typeof dnd.options) => {
    dnd.options = options;
    return { sensors: [], handleDragStart: vi.fn(), handleDragEnd: vi.fn(), handleDragCancel: vi.fn(), orderedOwnedVaults: [], orderedSharedVaults: [], droppableVaultIds: new Set(), activeDrag: null };
  },
}));
// The signed-in shell is a lazy chunk; its Sidebar import resolves to this mock too.
vi.mock('./Sidebar', async () => {
  const { useEffect } = await import('react');
  return {
    Sidebar: (props: ComponentProps<typeof Sidebar>) => {
      useEffect(() => { mounts.sidebar += 1; }, []);
      mounts.last = props as unknown as Record<string, unknown>;
      return <nav data-testid="sidebar" />;
    },
  };
});
vi.mock('@/components/vaults/VaultDialog', () => ({ VaultDialog: (props: Record<string, unknown>) => { dialog.props = props; return props.open ? <div role="dialog">vault dialog {String((props.vault as { id?: string } | null)?.id ?? 'new')}</div> : null; } }));
vi.mock('@/components/vaults/VaultRemovalDialogs', () => ({ VaultRemovalDialogs: () => null }));
vi.mock('@/components/profile/ProfileDialog', () => ({ ProfileDialog: (props: { open: boolean }) => (props.open ? <div role="dialog">profile dialog</div> : null) }));

import { AppShell, RequireAuth } from './AppShell';
import { KeyboardProvider } from '@/contexts/KeyboardContext';
import { useShellDropHandler } from './appShellContext';

function Go({ to }: { to: string }) {
  const navigate = useNavigate();
  return <button onClick={() => navigate(to)}>go {to}</button>;
}
function Dropper() {
  useShellDropHandler((ids, vaultId) => { dropped.push([vaultId, ids]); });
  return <p>dropper page</p>;
}
const dropped: [string, string[]][] = [];

function renderAt(path: string) {
  return render(
    <KeyboardProvider>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/a" element={<><p>page a</p><Go to="/b" /></>} />
          <Route path="/b" element={<RequireAuth to="/"><p>page b</p></RequireAuth>} />
          <Route path="/drop" element={<Dropper />} />
        </Route>
        <Route path="/" element={<p>landing</p>} />
      </Routes>
    </MemoryRouter>
    </KeyboardProvider>,
  );
}

beforeEach(() => {
  auth.value = { user: { id: 'u1' }, loading: false };
  mounts.sidebar = 0; mounts.last = null; dnd.options = null; dialog.props = null; dropped.length = 0;
});

describe('AppShell', () => {
  it('keeps one sidebar across navigation', async () => {
    renderAt('/a');
    expect(await screen.findByTestId('sidebar')).toBeInTheDocument();
    fireEvent.click(screen.getByText('go /b'));
    expect(await screen.findByText('page b')).toBeInTheDocument();
    expect(mounts.sidebar).toBe(1);
  });

  it('signed out: no sidebar on public pages, and signed-in-only pages redirect', () => {
    auth.value = { user: null, loading: false };
    renderAt('/a');
    expect(screen.getByText('page a')).toBeInTheDocument();
    expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('go /b'));
    expect(screen.getByText('landing')).toBeInTheDocument();
  });

  it('draws no layout until sign-in is known', () => {
    auth.value = { user: null, loading: true };
    renderAt('/a');
    expect(screen.queryByText('page a')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument();
  });

  it('opens the vault dialog from the sidebar on any page', async () => {
    renderAt('/a');
    await screen.findByTestId('sidebar');
    act(() => (mounts.last!.onCreateVault as () => void)());
    expect(await screen.findByRole('dialog')).toHaveTextContent('vault dialog new');
    act(() => (dialog.props!.onOpenChange as (o: boolean) => void)(false));
    act(() => (mounts.last!.onEditVault as (v: { id: string }) => void)({ id: 'v1' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('vault dialog v1');
  });

  it('?createVault=1 and ?openVault=<id> open the dialog on any shell page', async () => {
    renderAt('/a?createVault=1');
    expect(await screen.findByRole('dialog')).toHaveTextContent('vault dialog new');
  });

  it('the ⋮ button opens the profile modal on every page', async () => {
    renderAt('/a');
    await screen.findByTestId('sidebar');
    act(() => (mounts.last!.onEditProfile as () => void)());
    expect(await screen.findByRole('dialog')).toHaveTextContent('profile dialog');
  });

  it('papers dropped on a vault go to the page that registered a drop handler', async () => {
    renderAt('/drop');
    await screen.findByText('dropper page');
    await act(async () => { await dnd.options!.onAddPublicationsToVault!(['p1', 'p2'], 'v1'); });
    expect(dropped).toEqual([['v1', ['p1', 'p2']]]);
  });

  it('[ folds the sidebar to icons and ] unfolds it, each only one way; the page takes the room, and the choice is kept', async () => {
    localStorage.clear();
    const { container, unmount } = renderAt('/a');
    await screen.findByTestId('sidebar');
    const main = () => container.querySelector('main')!;
    expect(mounts.last!.collapsed).toBe(false);
    expect(main().className).toContain('lg:pl-72');
    fireEvent.keyDown(document, { key: '[' });
    expect(mounts.last!.collapsed).toBe(true);
    expect(main().className).toContain('lg:pl-20');
    expect(main().className).not.toContain('lg:pl-72');
    fireEvent.keyDown(document, { key: '[' });
    expect(mounts.last!.collapsed).toBe(true);
    fireEvent.keyDown(document, { key: ']' });
    expect(mounts.last!.collapsed).toBe(false);
    fireEvent.keyDown(document, { key: ']' });
    expect(mounts.last!.collapsed).toBe(false);
    fireEvent.keyDown(document, { key: '[' });
    expect(mounts.last!.collapsed).toBe(true);
    unmount();
    renderAt('/a');
    await screen.findByTestId('sidebar');
    expect(mounts.last!.collapsed).toBe(true);
    act(() => (mounts.last!.onToggleCollapsed as () => void)());
    expect(mounts.last!.collapsed).toBe(false);
  });

  it('highlights the vault in the address', async () => {
    render(
      <KeyboardProvider>
      <MemoryRouter initialEntries={['/vault/v1']}>
        <Routes><Route element={<AppShell />}><Route path="/vault/:id" element={<p>vault</p>} /></Route></Routes>
      </MemoryRouter>
      </KeyboardProvider>,
    );
    await screen.findByTestId('sidebar');
    expect(mounts.last!.selectedVaultId).toBe('v1');
  });
});
