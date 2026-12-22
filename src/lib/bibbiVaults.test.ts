import { describe, expect, it } from 'vitest';
import type { Vault } from '@/types/database';
import { bibbiVaults, canAskBibbi, vaultAudiences } from './bibbiVaults';

const v = (id: string, extra: Partial<Vault> = {}) => ({ id, name: `vault ${id}`, bibbi_allowed: false, archived_at: null, ...extra }) as Vault;

describe('bibbiVaults', () => {
  it('lists owned vaults first, then shared ones whose owner allows bibbi, leaving archived ones out', () => {
    const owned = [v('a'), v('b', { archived_at: '2026-12-01T00:00:00Z' })];
    const shared = [v('c', { bibbi_allowed: true }), v('d'), v('e', { bibbi_allowed: true, archived_at: '2026-12-01T00:00:00Z' })];
    expect(bibbiVaults(owned, shared)).toEqual([
      { id: 'a', name: 'vault a', shared: false },
      { id: 'c', name: 'vault c', shared: true },
    ]);
  });
});

describe('canAskBibbi', () => {
  it("lets the owner ask always, and a member only when the owner allows bibbi", () => {
    expect(canAskBibbi(true, v('a'), 'owner')).toBe(true);
    expect(canAskBibbi(false, v('a', { bibbi_allowed: true }), 'viewer')).toBe(true);
    expect(canAskBibbi(false, v('a', { bibbi_allowed: true }), 'editor')).toBe(true);
    expect(canAskBibbi(false, v('a'), 'editor')).toBe(false);
  });

  it("doesn't let a visitor of a public vault ask, nor anyone before the vault loads", () => {
    expect(canAskBibbi(false, v('a', { bibbi_allowed: true }), null)).toBe(false);
    expect(canAskBibbi(false, null, 'viewer')).toBe(false);
  });
});

describe('vaultAudiences', () => {
  it('names each vault and says whether other members use it (public visitors don\'t count)', () => {
    const owned = [v('mine', { visibility: 'private' }), v('team', { visibility: 'protected' }), v('open', { visibility: 'public' })];
    const shared = [v('theirs', { visibility: 'private' }), v('pub', { visibility: 'public' })];
    expect(Object.fromEntries(vaultAudiences(owned, shared))).toEqual({
      mine: { name: 'vault mine', members: false },
      team: { name: 'vault team', members: true },
      open: { name: 'vault open', members: false },
      theirs: { name: 'vault theirs', members: true },
      pub: { name: 'vault pub', members: true },
    });
  });
});
