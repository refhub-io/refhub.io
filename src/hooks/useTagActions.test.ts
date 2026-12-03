import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { Tag } from '@/types/database';

// A query builder that records each call and resolves to the result queued for its table+verb.
const calls: { table: string; verb: string; args: unknown[] }[] = [];
let lookupResult: { data: unknown; error: unknown } = { data: null, error: null };
let insertResult: { data: unknown; error: unknown } = { data: null, error: null };

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      let verb = 'select';
      const builder: Record<string, unknown> = {};
      const chain = (name: string) => (...args: unknown[]) => {
        if (name === 'insert') verb = 'insert';
        calls.push({ table, verb: name, args });
        return builder;
      };
      for (const name of ['select', 'insert', 'eq', 'is']) builder[name] = chain(name);
      builder.maybeSingle = () => Promise.resolve(lookupResult);
      builder.single = () => Promise.resolve(verb === 'insert' ? insertResult : lookupResult);
      return builder;
    },
  },
}));
vi.mock('@/lib/toast', () => ({ showToast: vi.fn() }));
vi.mock('@/lib/tagColors', () => ({ randomTagColor: () => '#random' }));

import { useTagActions } from './useTagActions';
import { showToast } from '@/lib/toast';

const tag = (over: Partial<Tag>): Tag => ({ id: 't', name: 'x', color: '#000', user_id: 'me', vault_id: null, parent_id: null, ...over }) as Tag;
const inserted = () => calls.find((c) => c.verb === 'insert')?.args[0] as Record<string, unknown> | undefined;
const toastTitles = () => vi.mocked(showToast).mock.calls.map(([t]) => t.title);

function setup(opts: { vaultId: string | null; tags?: Tag[]; canEdit?: boolean }) {
  const onCreated = vi.fn();
  const { result } = renderHook(() => useTagActions({ userId: 'me', tags: [], onCreated, ...opts }));
  return { createTag: result.current.createTag, onCreated };
}

beforeEach(() => {
  calls.length = 0;
  lookupResult = { data: null, error: null };
  insertResult = { data: tag({ id: 'new', name: 'ml' }), error: null };
  vi.mocked(showToast).mockClear();
});

describe('useTagActions: personal tags (dashboard)', () => {
  it('creates a tag without a vault and hands it to the page', async () => {
    const { createTag, onCreated } = setup({ vaultId: null });
    await expect(createTag('ml')).resolves.toMatchObject({ id: 'new' });
    expect(inserted()).toEqual({ name: 'ml', color: '#random', user_id: 'me', parent_id: null });
    expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: 'new' }));
  });

  it('refuses a name already loaded, in any case, without a request', async () => {
    const { createTag, onCreated } = setup({ vaultId: null, tags: [tag({ name: 'ML' })] });
    await expect(createTag('ml')).resolves.toBeNull();
    expect(calls).toEqual([]);
    expect(onCreated).not.toHaveBeenCalled();
    expect(vi.mocked(showToast).mock.calls[0][0].description).toMatch(/in your personal tags/);
  });

  it('ignores a vault tag of the same name', async () => {
    const { createTag } = setup({ vaultId: null, tags: [tag({ name: 'ml', vault_id: 'v1' })] });
    await expect(createTag('ml')).resolves.toMatchObject({ id: 'new' });
  });

  it('refuses a name the database already has, as personal tags have no unique constraint', async () => {
    lookupResult = { data: { id: 'old' }, error: null };
    const { createTag } = setup({ vaultId: null });
    await expect(createTag('ml')).resolves.toBeNull();
    expect(inserted()).toBeUndefined();
    expect(toastTitles()).toEqual(['Tag already exists']);
  });

  it('gives a child its parent colour', async () => {
    const { createTag } = setup({ vaultId: null, tags: [tag({ id: 'p', name: 'parent', color: '#parent' })] });
    await createTag('child', 'p');
    expect(inserted()).toMatchObject({ color: '#parent', parent_id: 'p' });
  });
});

describe('useTagActions: vault tags (vault page)', () => {
  it('creates a tag in the vault, relying on its unique constraint instead of a lookup', async () => {
    const { createTag } = setup({ vaultId: 'v1' });
    await createTag('ml');
    expect(inserted()).toEqual({ name: 'ml', color: '#random', user_id: 'me', parent_id: null, vault_id: 'v1' });
    expect(calls.filter((c) => c.verb === 'maybeSingle' || c.verb === 'is')).toEqual([]);
  });

  it('refuses a name in the same vault, and returns null rather than the existing tag', async () => {
    const { createTag } = setup({ vaultId: 'v1', tags: [tag({ name: 'Ml', vault_id: 'v1' })] });
    await expect(createTag('ml')).resolves.toBeNull();
    expect(vi.mocked(showToast).mock.calls[0][0].description).toMatch(/in this vault/);
  });

  it('allows a name used in another vault or as a personal tag', async () => {
    const { createTag } = setup({ vaultId: 'v1', tags: [tag({ name: 'ml', vault_id: 'v2' }), tag({ name: 'ml' })] });
    await expect(createTag('ml')).resolves.toMatchObject({ id: 'new' });
  });

  it('reports a unique violation from the database as a duplicate', async () => {
    insertResult = { data: null, error: { code: '23505', message: 'duplicate key' } };
    const { createTag } = setup({ vaultId: 'v1' });
    await expect(createTag('ml')).resolves.toBeNull();
    expect(toastTitles()).toEqual(['Tag already exists']);
  });

  it('reports any other failure', async () => {
    insertResult = { data: null, error: { message: 'permission denied' } };
    const { createTag } = setup({ vaultId: 'v1' });
    await expect(createTag('ml')).resolves.toBeNull();
    expect(vi.mocked(showToast).mock.calls[0][0]).toMatchObject({ title: 'Could not create tag', description: 'permission denied' });
  });

  it('does nothing without edit rights', async () => {
    const { createTag } = setup({ vaultId: 'v1', canEdit: false });
    await expect(createTag('ml')).resolves.toBeNull();
    expect(calls).toEqual([]);
    expect(showToast).not.toHaveBeenCalled();
  });
});
