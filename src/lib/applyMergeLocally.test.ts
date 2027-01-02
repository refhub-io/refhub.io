import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { applyMergeLocally, createEchoGuard, mergeIntoPdfMap, mergeIntoWholeVault } from './applyMergeLocally';
import type { WholeVault } from './vaultPaging';

const m = { survivorId: 'k', loserId: 'd', survivorPatch: { title: 'Kept title' } };

describe('mergeIntoWholeVault: the merge applied to the cached whole vault, as merge_vault_copies does it', () => {
  const whole = {
    publications: [{ id: 'k', title: 'old' }, { id: 'd', title: 'old' }, { id: 'x', title: 'other' }],
    publicationTags: [
      { id: 't1', vault_publication_id: 'k', tag_id: 'A' },
      { id: 't2', vault_publication_id: 'd', tag_id: 'A' }, // both had A: the duplicate link goes
      { id: 't3', vault_publication_id: 'd', tag_id: 'B' }, // only the dropped copy had B: moves over
    ],
    publicationRelations: [
      { id: 'r1', publication_id: 'd', related_publication_id: 'x', relation_type: 'cites' }, // re-pointed
      { id: 'r2', publication_id: 'k', related_publication_id: 'd', relation_type: 'cites' }, // becomes k→k: goes
      { id: 'r3', publication_id: 'k', related_publication_id: 'x', relation_type: 'cites' },
      { id: 'r4', publication_id: 'd', related_publication_id: 'x', relation_type: 'extends' },
    ],
    pdfAssetsMap: { d: 'https://drive/d.pdf' },
  } as unknown as WholeVault;
  const out = mergeIntoWholeVault(whole, m);

  it('drops the merged-away copy and patches the kept one', () => {
    expect(out.publications.map((p) => p.id)).toEqual(['k', 'x']);
    expect(out.publications[0].title).toBe('Kept title');
  });
  it('moves the tags the kept copy lacked, drops the ones it already had', () => {
    expect(out.publicationTags.map((t) => `${t.vault_publication_id}:${t.tag_id}`).sort()).toEqual(['k:A', 'k:B']);
  });
  it('re-points relations, dropping self-links and duplicates', () => {
    expect(out.publicationRelations.map((r) => `${r.publication_id}>${r.related_publication_id}:${r.relation_type}`).sort()).toEqual(['k>x:cites', 'k>x:extends']);
  });
  it('the kept copy takes the pdf when it had none', () => {
    expect(out.pdfAssetsMap).toEqual({ k: 'https://drive/d.pdf' });
  });
});

describe('mergeIntoPdfMap: the loaded pdfs after a merge', () => {
  it('the pdf the merge ended with shows on the kept copy, even when the dropped copy\'s was never loaded', () => {
    expect(mergeIntoPdfMap({ x: 'https://drive/x.pdf' }, { ...m, pdfUrl: 'https://drive/d.pdf' })).toEqual({ x: 'https://drive/x.pdf', k: 'https://drive/d.pdf' });
  });
  it('both had one and the dropped copy\'s was picked: it replaces the kept copy\'s', () => {
    expect(mergeIntoPdfMap({ k: 'https://drive/k.pdf', d: 'https://drive/d.pdf' }, { ...m, pdfUrl: 'https://drive/d.pdf' })).toEqual({ k: 'https://drive/d.pdf' });
  });
  it('no pdf known to the merge: the kept copy keeps its own, or takes the loaded dropped one', () => {
    expect(mergeIntoPdfMap({ k: 'https://drive/k.pdf', d: 'https://drive/d.pdf' }, m)).toEqual({ k: 'https://drive/k.pdf' });
    expect(mergeIntoPdfMap({ d: 'https://drive/d.pdf' }, m)).toEqual({ k: 'https://drive/d.pdf' });
  });
});

describe('createEchoGuard: the merge\'s own realtime echoes do not reload the whole vault', () => {
  it('knows the ids for a few seconds, then forgets them', () => {
    let now = 1000;
    const guard = createEchoGuard(() => now);
    guard.expect(['k', 'd']);
    expect(guard.isEcho('d')).toBe(true);
    expect(guard.isEcho('k', 'x')).toBe(true);
    expect(guard.isEcho('x')).toBe(false);
    now += 9000;
    expect(guard.isEcho('d')).toBe(false);
  });
});

describe('applyMergeLocally', () => {
  it('hands the merge to the vault content, which applies it in place', () => {
    const actions = { applyMerge: vi.fn() };
    applyMergeLocally(actions, m);
    expect(actions.applyMerge).toHaveBeenCalledWith(m);
  });

  it('the vault page uses it, and no longer reloads the whole vault after a merge', () => {
    const page = readFileSync('src/pages/VaultDetail.tsx', 'utf8');
    const handler = page.slice(page.indexOf('onMergeComplete='), page.indexOf('onMergeComplete=') + 200);
    expect(handler).toContain('applyMergeLocally(');
    expect(handler).not.toContain('refreshVaultContent');
  });
});
