-- bibbi on shared vaults (refhub-io/refhub.io#447): a vault's owner may let its members use bibbi on it.
-- Off by default. When on, anyone the vault is shared with (viewer or editor) can chat with bibbi about
-- it, and what they ask, with the papers bibbi reads to answer, goes to their own model provider.
-- No new policy: "Users can manage own vaults" already lets only the owner update a vault, and
-- members already read vault rows through "Users can view shared vaults".
ALTER TABLE public.vaults ADD COLUMN bibbi_allowed boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.vaults.bibbi_allowed IS
  'Owner lets the vault''s members (vault_shares) use bibbi on it. Owners can always use bibbi on their own vaults.';
