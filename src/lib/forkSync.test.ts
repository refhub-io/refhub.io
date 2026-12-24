import { describe, expect, it, vi, beforeEach } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
const { computeForkSyncReview, forkSyncToken, jsonbText, applyForkSync } = await import('./forkSync');
const { toJson } = await import('./json');
type Snapshot = Parameters<typeof computeForkSyncReview>[0];

const row = (id: string, canon: string | null, fields: Record<string, unknown> = {}, created_at = '2026-01-01T00:00:00Z') =>
  ({ id, original_publication_id: canon, created_at, title: 'T', authors: ['Ann'], year: 2020, ...fields }) as Snapshot['forkRows'][number];
const fieldsOf = (r: Record<string, unknown>) => toJson({ title: r.title ?? null, authors: r.authors ?? null, year: r.year ?? null });
const base = (over: Partial<Snapshot> = {}): Snapshot => ({
  forkRows: [], originalRows: [], baselines: [], forkTags: [], originalTags: [], forkAssignments: [], originalAssignments: [],
  forkRelations: [], originalRelations: [], syncBaseline: { known_papers: [], relations: [], declined_papers: [] }, ...over,
});

describe('forkSyncToken', () => {
  it('matches Postgres md5 of the jsonb text', () => {
    expect(jsonbText(['a', 'b'])).toBe('["a", "b"]');
    expect(forkSyncToken('x')).toBe('3fbf839fa0e778a20326ddc34f5cd588');
    expect(forkSyncToken(2020)).toBe('7b7a53e239400a13bd6be6c91c4f6c4e');
    expect(forkSyncToken(['a', 'b'])).toBe('4634e4a13c478a704b0bf870577a31dd');
    expect(forkSyncToken(null)).toBe('37a6259cc0c1dae299a7866489dff0bd');
    expect(forkSyncToken([])).toBe('d751713988987e9331980363e24189ce');
    expect(forkSyncToken('Ünïcode "q"\n\ttab\\')).toBe('43a4ed1848080c8e3e2fe15c0d50fda3');
    expect(forkSyncToken('\u0001ctl')).toBe('7c868a6eb3f3b973539c3f3842c80bdd');
  });
});

describe('computeForkSyncReview: fields', () => {
  it('shows only fields the original changed since the baseline, and flags ones both sides changed', () => {
    const review = computeForkSyncReview(base({
      forkRows: [row('f1', 'c1', { title: 'T', year: 2021, authors: ['Mine'] })],
      originalRows: [row('o1', 'c1', { title: 'T2', year: 2020, authors: ['Theirs'] })],
      baselines: [{ vault_publication_id: 'f1', fields: fieldsOf({ title: 'T', year: 2020, authors: ['Ann'] }), tags: [] }],
      syncBaseline: { known_papers: ['c1'], relations: [], declined_papers: [] },
    }));
    expect(review.changed).toHaveLength(1);
    const fields = review.changed[0].fields;
    expect(fields.map((f) => f.field)).toEqual(['title', 'authors']);
    expect(fields[0]).toMatchObject({ baseline: 'T', original: 'T2', yours: 'T', bothChanged: false, seen: forkSyncToken('T2') });
    expect(fields[1]).toMatchObject({ yours: ['Mine'], original: ['Theirs'], bothChanged: true });
  });

  it('a backfilled fork (baseline = its own values) offers every field that differs', () => {
    const fork = row('f1', 'c1', { title: 'Old' });
    const review = computeForkSyncReview(base({
      forkRows: [fork], originalRows: [row('o1', 'c1', { title: 'New' })],
      baselines: [{ vault_publication_id: 'f1', fields: fieldsOf(fork), tags: [] }],
      syncBaseline: { known_papers: ['c1'], relations: [], declined_papers: [] },
    }));
    expect(review.changed[0].fields.map((f) => [f.field, f.original])).toEqual([['title', 'New']]);
  });

  it('skips a null canon in the original and matches the oldest of duplicate canons', () => {
    const review = computeForkSyncReview(base({
      forkRows: [row('f1', 'c1', { title: 'T' })],
      originalRows: [row('o-null', null, { title: 'X' }), row('o-new', 'c1', { title: 'Newer' }, '2026-03-01T00:00:00Z'), row('o-old', 'c1', { title: 'Older' }, '2026-02-01T00:00:00Z')],
      baselines: [{ vault_publication_id: 'f1', fields: fieldsOf({ title: 'T', year: 2020, authors: ['Ann'] }), tags: [] }],
      syncBaseline: { known_papers: ['c1'], relations: [], declined_papers: [] },
    }));
    expect(review.changed[0].fields[0].original).toBe('Older');
    expect(review.added).toEqual([]);
  });
});

describe('computeForkSyncReview: a fork set up after the fact', () => {
  it("marks every field change on its first sync as uncertain, since its baseline is the fork's own values", () => {
    const fork = row('f1', 'c1', { title: 'Fixed by owner' });
    const snapshot = base({
      forkRows: [fork], originalRows: [row('o1', 'c1', { title: 'Original' })],
      baselines: [{ vault_publication_id: 'f1', fields: fieldsOf(fork), tags: [] }],
      syncBaseline: { known_papers: ['c1'], relations: [], declined_papers: [], backfilled: true },
    });
    expect(computeForkSyncReview(snapshot).changed[0].fields[0]).toMatchObject({ uncertain: true, bothChanged: false });
    expect(computeForkSyncReview({ ...snapshot, syncBaseline: { ...snapshot.syncBaseline, backfilled: undefined } }).changed[0].fields[0].uncertain).toBe(false);
  });
});

describe('computeForkSyncReview: tags', () => {
  it('lists tags added or removed against the baseline, ignoring ones the fork already matches', () => {
    const tagsO = [{ id: 'ta', name: 'area', parent_id: null }, { id: 'tm', name: 'maps', parent_id: 'ta' }, { id: 'tn', name: 'new', parent_id: null }, { id: 'tk', name: 'kept', parent_id: null }];
    const tagsF = [{ id: 'fk', name: 'Kept', parent_id: null }, { id: 'fg', name: 'gone', parent_id: null }];
    const fork = row('f1', 'c1');
    const review = computeForkSyncReview(base({
      forkRows: [fork], originalRows: [row('o1', 'c1')],
      baselines: [{ vault_publication_id: 'f1', fields: fieldsOf(fork), tags: ['gone', 'kept'] }],
      originalTags: tagsO, forkTags: tagsF,
      originalAssignments: [{ vault_publication_id: 'o1', tag_id: 'tm' }, { vault_publication_id: 'o1', tag_id: 'tn' }, { vault_publication_id: 'o1', tag_id: 'tk' }],
      forkAssignments: [{ vault_publication_id: 'f1', tag_id: 'fk' }, { vault_publication_id: 'f1', tag_id: 'fg' }],
      syncBaseline: { known_papers: ['c1'], relations: [], declined_papers: [] },
    }));
    expect(review.changed[0].tags).toEqual({ added: ['area › maps', 'new'], removed: ['gone'] });
  });
});

describe('computeForkSyncReview: papers', () => {
  const tags = [{ id: 'tm', name: 'maps', parent_id: null }];
  it('offers new papers (not in the fork, not known, not declined) with their tags and links', () => {
    const review = computeForkSyncReview(base({
      forkRows: [row('f1', 'c1')], originalRows: [row('o1', 'c1'), row('o3', 'c3', { title: 'Three', year: 2023 }), row('o4', 'c4'), row('o5', 'c5')],
      baselines: [{ vault_publication_id: 'f1', fields: fieldsOf(row('f1', 'c1')), tags: [] }],
      originalTags: tags, originalAssignments: [{ vault_publication_id: 'o3', tag_id: 'tm' }],
      originalRelations: [{ publication_id: 'o3', related_publication_id: 'o1', relation_type: 'cites' }],
      syncBaseline: { known_papers: ['c1', 'c4'], relations: [], declined_papers: ['c5'] },
    }));
    expect(review.added).toEqual([{ canon: 'c3', title: 'Three', year: 2023, authors: ['Ann'], tags: ['maps'], relations: 1 }]);
  });

  it("doesn't offer a paper the fork deleted (its canon is known), and does offer a detached one (new canon)", () => {
    const review = computeForkSyncReview(base({
      forkRows: [], originalRows: [row('o1', 'c1'), row('o2', 'c2-detached')],
      syncBaseline: { known_papers: ['c1', 'c2'], relations: [], declined_papers: [] },
    }));
    expect(review.added.map((p) => p.canon)).toEqual(['c2-detached']);
  });

  it("lists followed papers the original dropped, never the fork's own", () => {
    const review = computeForkSyncReview(base({
      forkRows: [row('f1', 'c1', { title: 'Dropped' }), row('own', 'mine', { title: 'Mine' })], originalRows: [],
      baselines: [{ vault_publication_id: 'f1', fields: fieldsOf(row('f1', 'c1')), tags: [] }],
      syncBaseline: { known_papers: ['c1'], relations: [], declined_papers: [] },
    }));
    expect(review.removed).toEqual([{ forkPaperId: 'f1', title: 'Dropped' }]);
  });
});

describe('computeForkSyncReview: relationships', () => {
  const rows = { forkRows: [row('f1', 'c1', { title: 'A' }), row('f2', 'c2', { title: 'B' }), row('f3', 'c3', { title: 'C' })], originalRows: [row('o1', 'c1'), row('o2', 'c2'), row('o3', 'c3'), row('o9', 'c9')] };
  it('adds, removes and retypes links between fork papers only', () => {
    const review = computeForkSyncReview(base({
      ...rows,
      originalRelations: [
        { publication_id: 'o1', related_publication_id: 'o2', relation_type: 'extends' },
        { publication_id: 'o2', related_publication_id: 'o3', relation_type: 'cites' },
        { publication_id: 'o1', related_publication_id: 'o9', relation_type: 'cites' },
      ],
      forkRelations: [{ publication_id: 'f1', related_publication_id: 'f2', relation_type: 'cites' }, { publication_id: 'f3', related_publication_id: 'f1', relation_type: 'cites' }],
      syncBaseline: { known_papers: ['c1', 'c2', 'c3', 'c9'], relations: [['c1', 'cites', 'c2'], ['c3', 'cites', 'c1']], declined_papers: [] },
    }));
    expect(review.relations).toEqual([
      { fromCanon: 'c1', toCanon: 'c2', fromTitle: 'A', toTitle: 'B', type: 'extends', previousType: 'cites', op: 'retype', yoursChanged: false },
      { fromCanon: 'c2', toCanon: 'c3', fromTitle: 'B', toTitle: 'C', type: 'cites', op: 'add', yoursChanged: false },
      { fromCanon: 'c3', toCanon: 'c1', fromTitle: 'C', toTitle: 'A', type: 'cites', op: 'remove', yoursChanged: false },
    ]);
    expect(review.total).toBe(3);
  });
});

describe('computeForkSyncReview: links the fork changed itself', () => {
  it('flags a retype of a link the fork retyped or added itself', () => {
    const review = computeForkSyncReview(base({
      forkRows: [row('f1', 'c1', { title: 'A' }), row('f2', 'c2', { title: 'B' }), row('f3', 'c3', { title: 'C' })],
      originalRows: [row('o1', 'c1'), row('o2', 'c2'), row('o3', 'c3')],
      originalRelations: [{ publication_id: 'o1', related_publication_id: 'o2', relation_type: 'extends' }, { publication_id: 'o2', related_publication_id: 'o3', relation_type: 'cites' }],
      forkRelations: [{ publication_id: 'f1', related_publication_id: 'f2', relation_type: 'related' }, { publication_id: 'f2', related_publication_id: 'f3', relation_type: 'extends' }],
      syncBaseline: { known_papers: ['c1', 'c2', 'c3'], relations: [['c1', 'cites', 'c2']], declined_papers: [] },
    }));
    expect(review.relations.map((r) => [r.fromCanon, r.op, r.yoursChanged])).toEqual([['c1', 'retype', true], ['c2', 'retype', true]]);
    const removedByFork = computeForkSyncReview(base({
      forkRows: [row('f1', 'c1', { title: 'A' }), row('f2', 'c2', { title: 'B' })], originalRows: [row('o1', 'c1'), row('o2', 'c2')],
      originalRelations: [{ publication_id: 'o1', related_publication_id: 'o2', relation_type: 'extends' }],
      syncBaseline: { known_papers: ['c1', 'c2'], relations: [['c1', 'cites', 'c2']], declined_papers: [] },
    }));
    expect(removedByFork.relations.map((r) => [r.op, r.yoursChanged])).toEqual([['add', true]]);
  });
});

describe('applyForkSync', () => {
  beforeEach(() => rpc.mockReset().mockResolvedValue({ data: { applied: { fields: 1, tags: 0, papers_added: 0, papers_removed: 0, relations: 0 }, rejected: 0, stale: 0 }, error: null }));
  it('sends at most 500 decisions per call, and final only on the last', async () => {
    const fields = Array.from({ length: 1200 }, (_, i) => ({ vault_publication_id: `f${i}`, field: 'title', accept: true, seen: 'x' }));
    const result = await applyForkSync('fork', { fields, tags: [], papers_added: [], papers_removed: [], relations: [] });
    expect(rpc).toHaveBeenCalledTimes(3);
    expect(rpc.mock.calls.map(([, a]) => [(a.p_decisions.fields as unknown[]).length, a.p_final])).toEqual([[500, false], [500, false], [200, true]]);
    expect(result.applied.fields).toBe(3);
  });
  it('still marks the sync done when there is nothing to decide', async () => {
    await applyForkSync('fork', { fields: [], tags: [], papers_added: [], papers_removed: [], relations: [] });
    expect(rpc).toHaveBeenCalledWith('apply_fork_sync', expect.objectContaining({ p_final: true }));
  });
  it('throws the server error', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'original_unavailable' } });
    await expect(applyForkSync('fork', { fields: [], tags: [], papers_added: [], papers_removed: [], relations: [] })).rejects.toThrow('original_unavailable');
  });
});
