import { describe, expect, it } from 'vitest';
import { publicVaultRedirect } from './publicVaultRedirect';

const publicVault = { visibility: 'public', public_slug: 'transformer-architectures' };

describe('publicVaultRedirect (#494)', () => {
  it('sends a signed-out visitor of a public vault to its public page', () => {
    expect(publicVaultRedirect({ signedIn: false, authLoading: false, vault: publicVault })).toBe('/public/transformer-architectures');
  });

  it('keeps signed-in people on the app page', () => {
    expect(publicVaultRedirect({ signedIn: true, authLoading: false, vault: publicVault })).toBeNull();
  });

  it('waits while sign-in is still being checked', () => {
    expect(publicVaultRedirect({ signedIn: false, authLoading: true, vault: publicVault })).toBeNull();
  });

  it('leaves private and protected vaults to the access screens', () => {
    expect(publicVaultRedirect({ signedIn: false, authLoading: false, vault: { visibility: 'private', public_slug: null } })).toBeNull();
    expect(publicVaultRedirect({ signedIn: false, authLoading: false, vault: { visibility: 'protected', public_slug: 'x' } })).toBeNull();
  });

  it('does nothing without a vault or a slug', () => {
    expect(publicVaultRedirect({ signedIn: false, authLoading: false, vault: null })).toBeNull();
    expect(publicVaultRedirect({ signedIn: false, authLoading: false, vault: { visibility: 'public', public_slug: null } })).toBeNull();
  });

  it('encodes the slug', () => {
    expect(publicVaultRedirect({ signedIn: false, authLoading: false, vault: { visibility: 'public', public_slug: 'a b' } })).toBe('/public/a%20b');
  });
});
