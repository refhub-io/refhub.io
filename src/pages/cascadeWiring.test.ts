// Cascading citation expansion replaces the augment dialog, for vaults you own only.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const vault = readFileSync('src/pages/VaultDetail.tsx', 'utf8');
const collection = readFileSync('src/pages/SmartCollectionDetail.tsx', 'utf8');

describe('cascade expansion wiring', () => {
  it('a vault offers it to its owner only (editors and viewers get nothing)', () => {
    expect(vault).toMatch(/onDiscoverRelated=\{isOwner \?/);
    expect(vault).toMatch(/onDiscoverByTopic=\{isOwner \?/);
    expect(vault).toMatch(/onExpandVault=\{isOwner \?/);
  });

  it('the vault page uses the cascade view, adding with citations, with a loader while the whole vault loads', () => {
    expect(vault).toMatch(/<CascadeExpansionDialog[\s\S]*?onAddPaper=\{handleAddExpandedPaper\}/);
    expect(vault).toMatch(/<LoadingDialog[\s\S]*?open=\{isExpandDialogOpen && wholeVaultReady == null\}/);
    expect(vault).not.toMatch(/VaultAugmentDialog/);
  });

  it('a smart collection seeds from its papers and adds only to a vault you own', () => {
    expect(collection).toMatch(/<CascadeExpansionDialog[\s\S]*?seedPapers=\{/);
    expect(collection).toMatch(/ownedVaults/);
    expect(collection).not.toMatch(/VaultAugmentDialog/);
  });

  it('the old dialog is gone', () => {
    expect(existsSync('src/components/publications/VaultAugmentDialog.tsx')).toBe(false);
  });
});

describe('provider keys say what each provider is used for, vault expansion included', () => {
  it('openalex finds papers when expanding a vault; semantic scholar scores their similarity', () => {
    const panel = readFileSync('src/components/profile/ProviderKeysPanel.tsx', 'utf8');
    expect(panel).toMatch(/openalex: \{[^}]*uses: '[^']*expanding a vault/);
    expect(panel).toMatch(/semantic_scholar: \{[^}]*uses: '[^']*similarity/);
  });

  it('the pages name the expand state for what it is now', () => {
    expect(vault + collection).not.toMatch(/[aA]ugment/);
  });
});
