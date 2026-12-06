import { describe, expect, it } from 'vitest';
import type { Publication } from '@/types/database';
import { deletionVaults, placePapers, planDeletion } from './paperDeletion';

const pub = (id: string, extra: Record<string, unknown> = {}) => ({ id, ...extra }) as unknown as Publication;
const link = (id: string, vault_id: string, original_publication_id: string | null) => ({ id, vault_id, original_publication_id });

// "paper" is a library record with copies in the user's vaults ml and reading, and in a vault
// shared with them as viewer; "solo" exists only as a copy in ml.
const library = [pub('paper'), pub('solo', { original_publication_id: null })];
const links = [
  link('paper@ml', 'ml', 'paper'),
  link('paper@reading', 'reading', 'paper'),
  link('paper@theirs', 'theirs', 'paper'),
  link('solo', 'ml', null),
];
const vaults = [
  { id: 'ml', name: 'ml', user_id: 'me' },
  { id: 'reading', name: 'reading', user_id: 'me' },
  { id: 'theirs', name: 'theirs', user_id: 'someone' },
];
const deletable = new Set(['ml', 'reading']);

describe('placePapers', () => {
  it("finds a library paper's copies, and treats a vault-only paper as its own copy", () => {
    const [paper, solo] = placePapers(library, library, links);
    expect(paper).toEqual({ entryId: 'paper', isLibraryRecord: true, copies: [
      { copyId: 'paper@ml', vaultId: 'ml' }, { copyId: 'paper@reading', vaultId: 'reading' }, { copyId: 'paper@theirs', vaultId: 'theirs' },
    ] });
    expect(solo).toEqual({ entryId: 'solo', isLibraryRecord: false, copies: [{ copyId: 'solo', vaultId: 'ml' }] });
  });
});

describe('deletionVaults', () => {
  it('counts papers per vault and marks where the user can delete', () => {
    const list = deletionVaults(placePapers(library, library, links), { userId: 'me', vaults, sharedVaultRoles: { theirs: 'viewer' } });
    expect(list.map((v) => [v.vault.id, v.paperCount, v.canDelete, v.shared])).toEqual([
      ['ml', 2, true, false], ['reading', 1, true, false], ['theirs', 1, false, true],
    ]);
  });

  it('lets an editor delete in a shared vault, marked as shared', () => {
    const list = deletionVaults(placePapers([library[0]], library, links), { userId: 'me', vaults, sharedVaultRoles: { theirs: 'editor' } });
    expect(list.find((v) => v.vault.id === 'theirs')).toMatchObject({ canDelete: true, shared: true });
  });
});

describe('planDeletion', () => {
  const placements = placePapers(library, library, links);

  it('every vault chosen: the copies and the library record go, and the viewer vault keeps its copy', () => {
    expect(planDeletion(placements, new Set(['ml', 'reading']), deletable)).toEqual({
      copyIds: ['paper@ml', 'paper@reading', 'solo'], libraryIds: ['paper'], removedEntryIds: ['paper', 'solo'],
    });
  });

  it('one vault kept: only the chosen copies go, and the library record stays', () => {
    expect(planDeletion(placements, new Set(['ml']), deletable)).toEqual({
      copyIds: ['paper@ml', 'solo'], libraryIds: [], removedEntryIds: ['solo'],
    });
  });

  it('a paper in no vault: just the library record', () => {
    expect(planDeletion(placePapers([pub('loose')], [pub('loose')], []), new Set(), deletable)).toEqual({
      copyIds: [], libraryIds: ['loose'], removedEntryIds: ['loose'],
    });
  });
});
