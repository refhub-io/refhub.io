-- Cascading citation expansion: adding a found paper with its citation links in one call (one
-- transaction). p_cites: vault papers the new paper cites; p_cited_by: vault papers citing it.
-- Every linked paper must be in the same vault. SECURITY INVOKER: creating the paper goes through
-- create_vault_publication (which checks the caller may edit the vault) and the links through
-- publication_relations' own policies. A link that already exists is kept, not doubled.
CREATE OR REPLACE FUNCTION public.add_vault_paper_with_citations(
  p_vault_id uuid,
  p_data jsonb,
  p_cites uuid[] DEFAULT '{}',
  p_cited_by uuid[] DEFAULT '{}'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  linked uuid[] := ARRAY(SELECT DISTINCT u FROM unnest(COALESCE(p_cites, '{}') || COALESCE(p_cited_by, '{}')) AS u);
  created jsonb;
  new_id uuid;
  added integer := 0;
BEGIN
  IF cardinality(linked) > 0 AND (
    SELECT count(*) FROM public.vault_publications WHERE id = ANY (linked) AND vault_id = p_vault_id
  ) <> cardinality(linked) THEN
    RAISE EXCEPTION 'every linked paper must be in this vault' USING ERRCODE = '22023';
  END IF;

  created := public.create_vault_publication(p_vault_id, p_data, '{}');
  new_id := (created -> 'publication' ->> 'id')::uuid;

  INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by)
  SELECT new_id, target, 'cites', auth.uid() FROM unnest(COALESCE(p_cites, '{}')) AS target
  UNION
  SELECT source, new_id, 'cites', auth.uid() FROM unnest(COALESCE(p_cited_by, '{}')) AS source
  ON CONFLICT (publication_id, related_publication_id) DO NOTHING;
  GET DIAGNOSTICS added = ROW_COUNT;

  RETURN created || jsonb_build_object('relations_added', added);
END;
$$;

REVOKE ALL ON FUNCTION public.add_vault_paper_with_citations(uuid, jsonb, uuid[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_vault_paper_with_citations(uuid, jsonb, uuid[], uuid[]) TO authenticated;
