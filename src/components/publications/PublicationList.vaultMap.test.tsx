import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { KeyboardProvider } from '@/contexts/KeyboardContext';
import { PublicationList } from './PublicationList';
import { DEFAULT_VISIBLE_COLUMNS } from './ViewSettings';

vi.mock('@/components/notifications/NotificationDropdown', () => ({ NotificationDropdown: () => null }));

const renderList = (onNeedsVaultMap: () => void) => render(
  <MemoryRouter>
    <KeyboardProvider>
      <PublicationList
        publications={[]}
        tags={[]}
        vaults={[]}
        publicationTagsMap={{}}
        relationsCountMap={{}}
        selectedVault={null}
        onExportBibtex={() => {}}
        onMobileMenuOpen={() => {}}
        onNeedsVaultMap={onNeedsVaultMap}
      />
    </KeyboardProvider>
  </MemoryRouter>,
);
const saveView = (settings: object) => localStorage.setItem('refhub-view-settings', JSON.stringify(settings));

describe('PublicationList asks for the vault map only when it needs it (#295)', () => {
  beforeEach(() => localStorage.clear());

  it('not with the default properties and no vault filter', () => {
    const onNeedsVaultMap = vi.fn();
    renderList(onNeedsVaultMap);
    expect(onNeedsVaultMap).not.toHaveBeenCalled();
  });

  it('when the vault property is shown', () => {
    saveView({ visibleColumns: { ...DEFAULT_VISIBLE_COLUMNS, vault: true } });
    const onNeedsVaultMap = vi.fn();
    renderList(onNeedsVaultMap);
    expect(onNeedsVaultMap).toHaveBeenCalled();
  });

  it('when a vault filter is set', () => {
    saveView({ filters: [{ id: 'f1', field: 'vault', operator: 'equals', value: 'v1' }] });
    const onNeedsVaultMap = vi.fn();
    renderList(onNeedsVaultMap);
    expect(onNeedsVaultMap).toHaveBeenCalled();
  });
});
