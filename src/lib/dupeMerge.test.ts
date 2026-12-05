import { describe, expect, it } from 'vitest';

import { BIBLIOGRAPHIC_FIELDS } from '@/lib/publicationSync';
import type { Publication } from '@/types/database';
import { buildMergePlan, listFieldConflicts, listVaultConflicts, planRelationRewrites, refreshCandidatesAfterMerge } from './dupeMerge';
import { DUPE_PRESETS, scorePair } from './dupeDetection';

const basePub = (over: Partial<Publication>): Publication =>
  ({
    id: 'x',
    user_id: 'u1',
    title: 'A Title',
    authors: ['Doe, Jane'],
    year: 2020,
    journal: 'A Journal',
    volume: null,
    issue: null,
    pages: null,
    doi: null,
    url: null,
    abstract: null,
    pdf_url: null,
    bibtex_key: null,
    publication_type: 'article',
    notes: null,
    booktitle: null,
    chapter: null,
    edition: null,
    editor: null,
    howpublished: null,
    institution: null,
    number: null,
    organization: null,
    publisher: null,
    school: null,
    series: null,
    type: null,
    eid: null,
    isbn: null,
    issn: null,
    keywords: null,
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
    ...over,
  }) as Publication;

describe('listFieldConflicts', () => {
  it('reports only fields where both sides are non-empty and different', () => {
    const left = basePub({ id: 'l', pages: '1-10', doi: '10.1/x', volume: null });
    const right = basePub({ id: 'r', pages: '1-12', doi: '10.1/x', volume: '3' });
    const conflicts = listFieldConflicts(left, right);
    expect(conflicts.map((c) => c.field)).toEqual(['pages']);
  });
});

describe('listVaultConflicts', () => {
  const links = [
    { id: 'c1', vault_id: 'v1', original_publication_id: 'l' },
    { id: 'c2', vault_id: 'v1', original_publication_id: 'r' },
    { id: 'c3', vault_id: 'v2', original_publication_id: 'r' },
    { id: 'c4', vault_id: 'v3', original_publication_id: 'other' },
  ];

  it('reports vaults containing copies of both papers', () => {
    const conflicts = listVaultConflicts('l', 'r', links);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].vault_id).toBe('v1');
    expect(conflicts[0].leftCopy.id).toBe('c1');
    expect(conflicts[0].rightCopy.id).toBe('c2');
  });
});

describe('buildMergePlan', () => {
  const left = basePub({ id: 'l', pages: '1-10', volume: null, abstract: 'left abstract' });
  const right = basePub({ id: 'r', pages: '1-12', volume: '3', abstract: null });
  const links = [
    { id: 'c1', vault_id: 'v1', original_publication_id: 'l' },
    { id: 'c2', vault_id: 'v1', original_publication_id: 'r' },
    { id: 'c3', vault_id: 'v2', original_publication_id: 'r' },
  ];

  it('applies field choices, auto-fills one-sided values, plans repoint/delete', () => {
    const plan = buildMergePlan(left, right, links, {
      survivor: 'left',
      fieldChoices: { pages: 'right' },
      vaultChoices: { v1: 'right' },
    });

    expect(plan.survivorId).toBe('l');
    expect(plan.loserId).toBe('r');
    // chosen from right
    expect(plan.survivorPatch.pages).toBe('1-12');
    // auto-filled from the non-empty side, no explicit choice needed
    expect(plan.survivorPatch.volume).toBe('3');
    // survivorPatch is written unconditionally, even where the resolved value
    // equals the survivor's own value — the client object may be display-merged
    // (Dashboard borrows fields from vault copies) and diverge from the DB row,
    // so every BIBLIOGRAPHIC_FIELDS entry must be present rather than diffed away.
    expect(plan.survivorPatch.abstract).toBe('left abstract');
    expect(plan.survivorPatch.title).toBe('A Title');
    expect(plan.survivorPatch.journal).toBe('A Journal');
    expect(Object.keys(plan.survivorPatch).sort()).toEqual([...BIBLIOGRAPHIC_FIELDS].sort());
    // v1 keeps the right copy (which belongs to the loser → re-point), left copy deleted
    expect(plan.deleteCopyIds).toEqual(['c1']);
    // c2 kept in v1 (re-pointed) + c3 un-conflicted loser copy (re-pointed)
    expect([...plan.repointCopyIds].sort()).toEqual(['c2', 'c3']);
    // c1 (dropped) relations must be re-pointed to the kept copy c2
    expect(plan.droppedCopyReplacements).toEqual([{ droppedCopyId: 'c1', keptCopyId: 'c2' }]);
  });

  it('defaults unspecified conflicted vaults to the survivor side', () => {
    const plan = buildMergePlan(left, right, links, {
      survivor: 'left',
      fieldChoices: {},
      vaultChoices: {},
    });
    // v1 defaults to left copy kept (already points at survivor, no repoint), right copy deleted
    expect(plan.deleteCopyIds).toEqual(['c2']);
    expect(plan.repointCopyIds).toEqual(['c3']);
    // c2 (dropped) relations must be re-pointed to the kept copy c1
    expect(plan.droppedCopyReplacements).toEqual([{ droppedCopyId: 'c2', keptCopyId: 'c1' }]);
  });
});

describe('planRelationRewrites', () => {
  const rel = (id: string, from: string, to: string, type = 'cites') => ({ id, publication_id: from, related_publication_id: to, relation_type: type });

  it('re-points the dropped copy\'s relations to the kept copy, in either direction', () => {
    const plan = planRelationRewrites('drop', 'keep', [rel('r1', 'drop', 'x'), rel('r2', 'y', 'drop')], []);
    expect(plan).toEqual({
      deleteIds: [],
      updates: [
        { id: 'r1', publication_id: 'keep', related_publication_id: 'x' },
        { id: 'r2', publication_id: 'y', related_publication_id: 'keep' },
      ],
    });
  });

  it('deletes a relation the kept copy already has, or one that would relate it to itself', () => {
    const plan = planRelationRewrites('drop', 'keep', [rel('r1', 'drop', 'x'), rel('r2', 'drop', 'keep')], [rel('k', 'keep', 'x')]);
    expect(plan.deleteIds).toEqual(['r1', 'r2']);
    expect(plan.updates).toEqual([]);
  });

  it('deletes a relation the kept copy has between the same papers under another type (one per pair)', () => {
    const plan = planRelationRewrites('drop', 'keep', [rel('r1', 'drop', 'x', 'extends')], [rel('k', 'keep', 'x', 'cites')]);
    expect(plan.deleteIds).toEqual(['r1']);
    expect(plan.updates).toEqual([]);
  });

  it('keeps the reverse direction, which is a different pair', () => {
    const plan = planRelationRewrites('drop', 'keep', [rel('r1', 'x', 'drop')], [rel('k', 'keep', 'x')]);
    expect(plan.updates).toEqual([{ id: 'r1', publication_id: 'x', related_publication_id: 'keep' }]);
  });

  it('keeps one of two dropped relations that become the same relation', () => {
    const plan = planRelationRewrites('drop', 'keep', [rel('r1', 'drop', 'x'), rel('r2', 'drop', 'x')], []);
    expect(plan.updates.map((u) => u.id)).toEqual(['r1']);
    expect(plan.deleteIds).toEqual(['r2']);
  });
});

describe('refreshCandidatesAfterMerge', () => {
  const config = DUPE_PRESETS.balanced;
  const pair = (left: Publication, right: Publication) => ({ left, right, result: scorePair(left, right, config) });
  const kept = basePub({ id: 'kept', title: 'Graph Layout Stability', authors: ['Doe, Jane'], year: 2020 });
  const loser = basePub({ id: 'loser', title: 'Graph Layout Stability', authors: ['Doe, Jane'], year: 2020 });
  const other = basePub({ id: 'other', title: 'Graph Layout Stability', authors: ['Doe, Jane'], year: 2020 });
  const unrelated = basePub({ id: 'u1', title: 'Treemap Ordering', authors: ['Smith, Bob'], year: 2020 });
  const unrelated2 = basePub({ id: 'u2', title: 'Treemap Ordering', authors: ['Smith, Bob'], year: 2020 });

  it('drops pairs with the deleted paper and shows the kept paper\'s merged fields', () => {
    const out = refreshCandidatesAfterMerge(
      [pair(kept, loser), pair(loser, other), pair(kept, other), pair(unrelated, unrelated2)],
      { survivorId: 'kept', loserId: 'loser', survivorPatch: { journal: 'IEEE VIS' } },
      config,
    );
    expect(out.map((c) => `${c.left.id}:${c.right.id}`)).toEqual(['kept:other', 'u1:u2']);
    expect(out[0].left.journal).toBe('IEEE VIS');
    expect(out[0].result).toEqual(scorePair({ ...kept, journal: 'IEEE VIS' }, other, config));
  });

  it('drops a kept paper\'s pair that the merge pushed below the threshold', () => {
    const out = refreshCandidatesAfterMerge(
      [pair(kept, other)],
      { survivorId: 'kept', loserId: 'loser', survivorPatch: { title: 'Something Else Entirely About Fonts', authors: ['Ng, Ada'], year: 1990 } },
      config,
    );
    expect(out).toEqual([]);
  });
});
