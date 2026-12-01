-- Accepting an inbox item in the web app is one transaction (#225). The inbox page made separate
-- calls: it inserted the paper, copied it into the vault, linked its tags, then marked the item
-- accepted. A failure between them left the paper behind with the item still pending, and
-- accepting the item again made a second paper.
--
-- The API's accept_inbox_item(item, vault, tags, user) already does all of it in one call, for the
-- user it's given. Only the service role may call it, and the API checks the vault first. This adds
-- accept_inbox_item(item, vault, tags) for signed-in users: it checks that the user can edit the
-- vault, then calls the API's version as that user, so the web app and the API accept items the
-- same way. It runs as its owner, past row-level security, so the vault check has to be its own.

CREATE OR REPLACE FUNCTION public.accept_inbox_item(p_inbox_item_id uuid, p_target_vault_id uuid, p_tag_ids uuid[])
RETURNS TABLE(vault_publication_id uuid, publication_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL OR NOT public.can_edit_vault(p_target_vault_id, me) THEN
    RAISE EXCEPTION 'you can''t add papers to this vault' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT a.vault_publication_id, a.publication_id
  FROM public.accept_inbox_item(p_inbox_item_id, p_target_vault_id, p_tag_ids, me) AS a;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_inbox_item(uuid, uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_inbox_item(uuid, uuid, uuid[]) TO authenticated;
-- The API's version stays the service role's alone, as production has it.
REVOKE ALL ON FUNCTION public.accept_inbox_item(uuid, uuid, uuid[], uuid) FROM PUBLIC, anon, authenticated;
