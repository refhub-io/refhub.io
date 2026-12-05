-- Vault editors can change and delete a vault's relations, not only the relation's creator
-- (refhub-io/.netlify#49). Tags and papers already work this way; relations were the exception:
-- only the creator could change a relation's type, and only the creator or the vault owner could
-- delete one, while the API let any editor do both. The API now runs these writes under RLS, so the
-- rule is decided here, for the web app and the API alike.
--
-- Who may write a relation: its creator, or the owner or an editor of the vault holding either of
-- its papers (for an update: the vault holding publication_id), while that vault isn't archived.
-- created_by can no longer be changed by an update, so a wider update rule can't rewrite authorship.

DROP POLICY IF EXISTS "publication_relations_update" ON public.publication_relations;
CREATE POLICY "publication_relations_update" ON public.publication_relations
  FOR UPDATE TO authenticated
  USING (
    created_by = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.vault_publications vp
      JOIN public.vaults v ON v.id = vp.vault_id
      LEFT JOIN public.vault_shares vs ON vs.vault_id = v.id AND vs.shared_with_user_id = (SELECT auth.uid())
      WHERE vp.id = publication_relations.publication_id
        AND v.archived_at IS NULL
        AND (v.user_id = (SELECT auth.uid()) OR vs.role = ANY (ARRAY['editor'::public.vault_permission, 'owner'::public.vault_permission]))
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.vault_publications vp
      JOIN public.vaults v ON v.id = vp.vault_id
      LEFT JOIN public.vault_shares vs ON vs.vault_id = v.id AND vs.shared_with_user_id = (SELECT auth.uid())
      WHERE vp.id = publication_relations.publication_id
        AND v.archived_at IS NULL
        AND (v.user_id = (SELECT auth.uid()) OR vs.role = ANY (ARRAY['editor'::public.vault_permission, 'owner'::public.vault_permission]))
    )
  );

DROP POLICY IF EXISTS "publication_relations_delete" ON public.publication_relations;
CREATE POLICY "publication_relations_delete" ON public.publication_relations
  FOR DELETE TO authenticated
  USING (
    created_by = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.vault_publications vp
      JOIN public.vaults v ON v.id = vp.vault_id
      LEFT JOIN public.vault_shares vs ON vs.vault_id = v.id AND vs.shared_with_user_id = (SELECT auth.uid())
      WHERE vp.id IN (publication_relations.publication_id, publication_relations.related_publication_id)
        AND v.archived_at IS NULL
        AND (v.user_id = (SELECT auth.uid()) OR vs.role = ANY (ARRAY['editor'::public.vault_permission, 'owner'::public.vault_permission]))
    )
  );

-- An update keeps the relation's creator.
CREATE OR REPLACE FUNCTION public.keep_relation_created_by() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.created_by := OLD.created_by;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS publication_relations_keep_created_by ON public.publication_relations;
CREATE TRIGGER publication_relations_keep_created_by
  BEFORE UPDATE ON public.publication_relations
  FOR EACH ROW EXECUTE FUNCTION public.keep_relation_created_by();
