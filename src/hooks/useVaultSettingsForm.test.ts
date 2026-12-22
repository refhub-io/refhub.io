import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { Vault } from '@/types/database';

// Slugs taken by other vaults, and which vaults are forks.
const { takenSlugs, forks } = vi.hoisted(() => ({ takenSlugs: new Map<string, string>(), forks: new Set<string>() }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      let value = '';
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = (_c: string, v: string) => { value = v; return b; };
      b.maybeSingle = () => Promise.resolve({
        data: table === 'vaults' ? (takenSlugs.has(value) ? { id: takenSlugs.get(value) } : null) : (forks.has(value) ? { id: 'fork' } : null),
        error: null,
      });
      return b;
    },
  },
}));

import { useVaultSettingsForm, VAULT_COLORS } from './useVaultSettingsForm';

const vault = (extra: Partial<Vault> = {}) => ({
  id: 'vault-1', name: 'My Vault', description: null, color: '#3b82f6', category: null, abstract: null, visibility: 'private', public_slug: null, ...extra,
}) as Vault;
type Props = { vault: Vault | null; open: boolean };
const setup = (initial: Props) => renderHook((p: Props) => useVaultSettingsForm(p.vault, p.open), { initialProps: initial });

beforeEach(() => {
  takenSlugs.clear();
  forks.clear();
});

describe('useVaultSettingsForm', () => {
  it("fills the form from the vault, with a slug from its name, and starts saved", () => {
    const { result } = setup({ vault: vault({ description: 'tag', category: 'Biology' }), open: true });
    expect(result.current).toMatchObject({ name: 'My Vault', description: 'tag', category: 'Biology', abstract: '', color: '#3b82f6', visibility: 'private', publicSlug: 'my-vault' });
    expect(result.current.hasUnsavedChanges).toBe(false);
  });

  it('starts a new vault empty, private, with a palette color', () => {
    const { result } = setup({ vault: null, open: true });
    expect(result.current).toMatchObject({ name: '', visibility: 'private', publicSlug: '' });
    expect(VAULT_COLORS).toContain(result.current.color);
  });

  it('tracks unsaved changes until saved or discarded, and starts over on reopen', () => {
    const { result, rerender } = setup({ vault: vault(), open: true });
    act(() => { result.current.setName('Renamed'); });
    expect(result.current.hasUnsavedChanges).toBe(true);
    act(() => { result.current.setName('My Vault'); });
    expect(result.current.hasUnsavedChanges).toBe(false);
    act(() => { result.current.setAbstract('about'); });
    act(() => { result.current.markSaved(); });
    expect(result.current.hasUnsavedChanges).toBe(false);
    act(() => { result.current.setColor('#ef4444'); });
    act(() => { result.current.discardChanges(); });
    expect(result.current.hasUnsavedChanges).toBe(false);
    rerender({ vault: vault(), open: false });
    rerender({ vault: vault(), open: true });
    expect(result.current).toMatchObject({ abstract: '', color: '#3b82f6', hasUnsavedChanges: false });
  });

  it('keeps a fork public', async () => {
    forks.add('vault-1');
    const { result } = setup({ vault: vault(), open: true });
    await waitFor(() => expect(result.current.isForkedVault).toBe(true));
    expect(result.current.visibility).toBe('public');
    act(() => { result.current.setVisibility('private'); });
    expect(result.current.visibility).toBe('public');
  });

  it('normalizes a typed slug, and says whether it is free after a pause', async () => {
    takenSlugs.set('taken-slug', 'other-vault');
    takenSlugs.set('mine', 'vault-1');
    const { result } = setup({ vault: vault({ visibility: 'public' }), open: true });
    act(() => { result.current.setPublicSlug('Taken Slug!'); });
    expect(result.current.publicSlug).toBe('taken-slug');
    expect(result.current.slugAvailable).toBeNull();
    await waitFor(() => expect(result.current.slugAvailable).toBe(false), { timeout: 2000 });
    act(() => { result.current.setPublicSlug('mine'); });
    await waitFor(() => expect(result.current.slugAvailable).toBe(true), { timeout: 2000 });
  });

  it("doesn't check the slug of a vault that isn't public", async () => {
    const { result } = setup({ vault: vault(), open: true });
    await new Promise((r) => setTimeout(r, 600));
    expect(result.current.slugAvailable).toBeNull();
    expect(result.current.checkingSlug).toBe(false);
  });

  it('saves a private vault without a slug, and a public one with the next free slug', async () => {
    const { result } = setup({ vault: vault({ description: '' }), open: true });
    let payload: Partial<Vault> = {};
    await act(async () => { payload = await result.current.buildSavePayload(); });
    expect(payload).toEqual({ name: 'My Vault', description: null, color: '#3b82f6', category: null, abstract: null, visibility: 'private', public_slug: null, bibbi_allowed: false });

    takenSlugs.set('my-vault', 'other-vault');
    takenSlugs.set('my-vault-2', 'other-vault');
    act(() => { result.current.setVisibility('public'); });
    await act(async () => { payload = await result.current.buildSavePayload(); });
    expect(payload).toMatchObject({ visibility: 'public', public_slug: 'my-vault-3' });
    expect(result.current.publicSlug).toBe('my-vault-3');
  });
  it("carries the owner's bibbi switch: from the vault, as an unsaved change, into the save", async () => {
    const { result } = setup({ vault: vault({ bibbi_allowed: false }), open: true });
    expect(result.current.bibbiAllowed).toBe(false);
    act(() => result.current.setBibbiAllowed(true));
    expect(result.current.hasUnsavedChanges).toBe(true);
    expect(await result.current.buildSavePayload()).toMatchObject({ bibbi_allowed: true });
    const fresh = setup({ vault: null, open: true });
    expect(fresh.result.current.bibbiAllowed).toBe(false);
  });
});
