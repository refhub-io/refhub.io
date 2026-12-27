-- A key limited to some vaults is revoked when the last of them is deleted.
--
-- A key's vault limits are rows in api_key_vaults, deleted with their vault (ON DELETE CASCADE).
-- The API reads a key with no rows as unlimited, so deleting a limited key's last vault, or for a
-- shared vault its owner deleting it, silently turned the key into one reaching every vault the
-- user can. No rows must not mean no limit: the key is revoked instead, and shows as revoked in
-- the user's key list. Keys created without vault limits never have rows, so they're untouched.
-- Deleting the key itself also deletes its rows; the update then finds no key, and does nothing.
--
-- Two vaults of one key deleted at the same time: each delete, checking alone, would still see the
-- other's row (not yet committed), and neither would revoke the key. So the trigger first locks the
-- key's row: the second delete waits for the first to commit, and its check (a new statement, so a
-- new snapshot) then sees no rows left and revokes the key.

CREATE OR REPLACE FUNCTION public.revoke_api_key_without_vaults()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM 1 FROM public.api_keys WHERE id = OLD.api_key_id FOR UPDATE;
  UPDATE public.api_keys AS k
  SET revoked_at = now()
  WHERE k.id = OLD.api_key_id
    AND k.revoked_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.api_key_vaults AS kv WHERE kv.api_key_id = OLD.api_key_id);
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_api_key_without_vaults() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS api_key_vaults_revoke_when_last_gone ON public.api_key_vaults;
CREATE TRIGGER api_key_vaults_revoke_when_last_gone
AFTER DELETE ON public.api_key_vaults
FOR EACH ROW EXECUTE FUNCTION public.revoke_api_key_without_vaults();
