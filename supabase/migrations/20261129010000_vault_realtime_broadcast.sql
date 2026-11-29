-- Live changes to a vault's tag links and relations go only to that vault's open pages (#259).
--
-- The vault page subscribed to publication_tags and publication_relations without a filter:
-- neither table has a vault column, and Postgres Changes can't filter deletes. So every change
-- the user could see, in any vault (public ones included), streamed to every open vault page,
-- which threw away all but its own. Now a trigger sends each change to a private broadcast
-- topic per vault, 'vault:<id>', and only those who can view the vault may receive it.

-- Sends a tag link or relation change to every vault it touches:
-- - a tag link on a vault's copy: that vault;
-- - a tag link on a canonical paper: every vault holding a copy of it;
-- - a relation: the vaults of both its papers.
-- When a paper is deleted, its links and relations go with it and the vault can't be looked up
-- any more; the page already drops them with the paper. A failed send never fails the write: the
-- page catches up when its connection comes back.
CREATE OR REPLACE FUNCTION public.broadcast_vault_paper_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  vault_ids uuid[];
  vault_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'publication_tags' THEN
    vault_ids := ARRAY(
      SELECT vp.vault_id FROM public.vault_publications AS vp
      WHERE vp.id IN (NEW.vault_publication_id, OLD.vault_publication_id)
      UNION
      SELECT vp.vault_id FROM public.vault_publications AS vp
      WHERE vp.original_publication_id IN (NEW.publication_id, OLD.publication_id));
  ELSE
    vault_ids := ARRAY(
      SELECT DISTINCT vp.vault_id FROM public.vault_publications AS vp
      WHERE vp.id IN (NEW.publication_id, NEW.related_publication_id, OLD.publication_id, OLD.related_publication_id));
  END IF;

  FOREACH vault_id IN ARRAY vault_ids LOOP
    BEGIN
      PERFORM realtime.broadcast_changes('vault:' || vault_id::text, TG_OP, TG_OP, TG_TABLE_NAME, TG_TABLE_SCHEMA, NEW, OLD);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'broadcast to vault % failed: %', vault_id, SQLERRM;
    END;
  END LOOP;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.broadcast_vault_paper_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS publication_tags_broadcast ON public.publication_tags;
CREATE TRIGGER publication_tags_broadcast
  AFTER INSERT OR UPDATE OR DELETE ON public.publication_tags
  FOR EACH ROW EXECUTE FUNCTION public.broadcast_vault_paper_change();

DROP TRIGGER IF EXISTS publication_relations_broadcast ON public.publication_relations;
CREATE TRIGGER publication_relations_broadcast
  AFTER INSERT OR UPDATE OR DELETE ON public.publication_relations
  FOR EACH ROW EXECUTE FUNCTION public.broadcast_vault_paper_change();

-- Who may join a vault's topic: anyone who can view the vault, as with reading its papers. Only
-- the trigger sends; there's no policy for clients to.
DROP POLICY IF EXISTS "Vault viewers receive their vault's changes" ON realtime.messages;
CREATE POLICY "Vault viewers receive their vault's changes"
  ON realtime.messages
  FOR SELECT
  TO authenticated
  USING (
    realtime.messages.extension = 'broadcast'
    AND CASE
      WHEN realtime.topic() ~ '^vault:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        THEN public.user_can_access_vault(substring(realtime.topic() FROM 7)::uuid, 'viewer')
      ELSE false
    END
  );
