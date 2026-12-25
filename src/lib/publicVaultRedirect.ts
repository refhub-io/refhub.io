/**
 * Where a signed-out visitor of a vault's app address (`/vault/<id>`) should go instead (#494).
 * The app page needs an account to be useful; a public vault already has a page for visitors,
 * `/public/<slug>`, so send them there. Private and protected vaults keep their access screens.
 */
export function publicVaultRedirect({ signedIn, authLoading, vault }: {
  signedIn: boolean;
  authLoading: boolean;
  vault: { visibility: string | null; public_slug: string | null } | null;
}): string | null {
  if (signedIn || authLoading || !vault) return null;
  if (vault.visibility !== 'public' || !vault.public_slug) return null;
  return `/public/${encodeURIComponent(vault.public_slug)}`;
}
