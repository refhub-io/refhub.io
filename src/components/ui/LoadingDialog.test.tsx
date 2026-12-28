import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LoadingDialog } from './LoadingDialog';

describe('LoadingDialog', () => {
  it('opens at once with a loader, titled for screen readers, in the given frame', () => {
    render(<LoadingDialog open onOpenChange={vi.fn()} title="vault analytics" message="loading_papers" className="h-[90vh] w-[95vw]" />);
    const dialog = screen.getByRole('dialog', { name: 'vault analytics' });
    expect(dialog.className).toContain('h-[90vh]');
    expect(screen.getByRole('status')).toHaveTextContent('// loading_papers');
  });
});

describe('dialogs that wait for a whole vault or library', () => {
  it('show a loading dialog while they wait, instead of nothing', () => {
    const vault = readFileSync('src/pages/VaultDetail.tsx', 'utf8');
    expect(vault).toMatch(/<LoadingDialog[\s\S]*?open=\{isGraphOpen && wholeVaultReady == null\}/);
    expect(vault).toMatch(/<LoadingDialog[\s\S]*?open=\{isDupeCheckOpen && wholeVaultReady == null\}/);
    const dashboard = readFileSync('src/pages/Dashboard.tsx', 'utf8');
    expect(dashboard).toMatch(/<LoadingDialog[\s\S]*?open=\{isDupeCheckOpen && library == null\}/);
  });
});

describe('find_duplicates in a vault', () => {
  it('is offered to those who can edit it, and merges in the vault (scope)', () => {
    const vault = readFileSync('src/pages/VaultDetail.tsx', 'utf8');
    expect(vault).toMatch(/onFindDuplicates=\{canEdit \? \(\) => setIsDupeCheckOpen\(true\) : undefined\}/);
    expect(vault).toMatch(/<DuplicateCheckDialog[\s\S]*?scope=\{\{ vaultId:/);
  });
});
