import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OPTION_ACTIVE } from './optionHighlight';

// Autocomplete results highlight in refhub's purple, not the green accent (the @ list in bibbi,
// the model picker, sharing a vault, a paper's relations).
const AUTOCOMPLETES = [
  'src/components/bibbi/ChatComposer.tsx',
  'src/components/profile/ModelInput.tsx',
  'src/components/vaults/VaultShareSection.tsx',
  'src/components/publications/RelatedPapersSection.tsx',
];

describe('autocomplete highlights', () => {
  it('are purple', () => {
    expect(OPTION_ACTIVE).toContain('bg-primary');
  });

  it.each(AUTOCOMPLETES)('%s highlights results with the shared purple, never the green accent', (file) => {
    const source = readFileSync(file, 'utf8');
    expect(source).toMatch(/OPTION_(ACTIVE|HOVER|FOCUS)/);
    expect(source).not.toMatch(/bg-accent/);
  });
});
