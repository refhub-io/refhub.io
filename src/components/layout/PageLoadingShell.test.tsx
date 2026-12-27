import { describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ComponentProps } from 'react';
import type { SidebarDndBoundary } from '@/components/layout/SidebarDndBoundary';
import { PageLoadingShell } from './PageLoadingShell';

type SidebarProps = ComponentProps<typeof SidebarDndBoundary>;
const captured: { props?: SidebarProps } = {};

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, loading: false }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useVaults', () => ({ useVaults: () => ({ ownedVaults: [], sharedVaults: [] }) }));
vi.mock('@/components/layout/SidebarDndBoundary', () => ({
  SidebarDndBoundary: (props: SidebarProps) => { captured.props = props; return null; },
}));

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname + location.search}</output>;
}

describe('PageLoadingShell', () => {
  it("gives the sidebar a vault settings action, as every page does, so its rows don't change width when the page arrives", () => {
    // Without it the rows draw without their settings button, then gain it when the page replaces
    // the shell: names narrow, wrap, and everything below the list moves.
    const { getByTestId } = render(
      <MemoryRouter initialEntries={['/vault/v1']}>
        <Routes><Route path="*" element={<><PageLoadingShell message="loading" /><Where /></>} /></Routes>
      </MemoryRouter>,
    );
    expect(captured.props?.onEditVault).toBeTypeOf('function');
    act(() => captured.props!.onEditVault!({ id: 'v9' } as Parameters<NonNullable<SidebarProps['onEditVault']>>[0]));
    expect(getByTestId('where').textContent).toBe('/dashboard?openVault=v9');
  });
});
