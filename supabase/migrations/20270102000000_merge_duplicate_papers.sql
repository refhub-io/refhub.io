-- Merge duplicate papers in one transaction (engineering rule 2, CONTRIBUTING.md).
--
-- The find_duplicates wizard (src/lib/dupeMerge.ts) used to apply a merge as about ten writes from
-- the browser: patch the kept paper, re-point the dropped copies' links, delete those copies,
-- re-point the other copies, move tags and stored pdfs, delete the duplicate. A failure part way
-- left the merge half done. This does the same steps in one function, so it all happens or none
-- of it does.
--
-- It runs as the caller (SECURITY INVOKER), so row-level security decides exactly what it did
-- before: each step that changes fewer rows than planned (RLS hides or refuses some) raises, and
-- the whole merge rolls back.
--
-- p_plan (buildMergePlan's MergePlan, in snake_case):
--   survivor_id, loser_id: the kept paper and the duplicate (publications.id)
--   survivor_patch: the chosen bibliographic fields; other keys are ignored
--   repoint_copy_ids: copies of the duplicate that now follow the kept paper
--   delete_copy_ids: copies of the duplicate that go (their vault already has the kept paper)
--   dropped_copy_replacements: [{ dropped_copy_id, kept_copy_id }]: links of a dropped copy move
--     to the kept copy in its vault first; one that would link the copy to itself, or repeat a
--     link the kept copy already has, goes (one link per pair: unique_relation)
CREATE OR REPLACE FUNCTION public.merge_duplicate_papers(p_plan jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  survivor uuid := (p_plan ->> 'survivor_id')::uuid;
  loser uuid := (p_plan ->> 'loser_id')::uuid;
  patch jsonb := COALESCE(p_plan -> 'survivor_patch', '{}'::jsonb);
  repoint uuid[] := ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_plan -> 'repoint_copy_ids', '[]'::jsonb))::uuid);
  dropped uuid[] := ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_plan -> 'delete_copy_ids', '[]'::jsonb))::uuid);
  sets text[];
  r record;
  rel record;
  n int;
BEGIN
  IF survivor IS NULL OR loser IS NULL OR survivor = loser THEN
    RAISE EXCEPTION 'invalid_plan: a merge needs two different papers' USING ERRCODE = '22023';
  END IF;

  -- 1. The kept paper takes the chosen bibliographic fields (the list fork sync uses too).
  sets := ARRAY(SELECT format('%1$I = r.%1$I', k) FROM jsonb_object_keys(patch) AS k WHERE k = ANY (public._fork_sync_fields()));
  IF cardinality(sets) > 0 THEN
    EXECUTE format('UPDATE public.publications AS p SET %s FROM jsonb_populate_record(NULL::public.publications, $1) AS r WHERE p.id = $2',
      array_to_string(sets, ', ')) USING patch, survivor;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 0 THEN RAISE EXCEPTION 'updating merged fields: the kept paper could not be changed' USING ERRCODE = '42501'; END IF;
  END IF;

  -- 2. Links of copies about to go move to the kept copy in the same vault.
  FOR r IN SELECT (x ->> 'dropped_copy_id')::uuid AS gone, (x ->> 'kept_copy_id')::uuid AS kept
           FROM jsonb_array_elements(COALESCE(p_plan -> 'dropped_copy_replacements', '[]'::jsonb)) AS x LOOP
    FOR rel IN
      SELECT pr.id,
        CASE WHEN pr.publication_id = r.gone THEN r.kept ELSE pr.publication_id END AS from_id,
        CASE WHEN pr.related_publication_id = r.gone THEN r.kept ELSE pr.related_publication_id END AS to_id
      FROM public.publication_relations AS pr
      WHERE pr.publication_id = r.gone OR pr.related_publication_id = r.gone
      ORDER BY pr.created_at, pr.id
    LOOP
      IF rel.from_id = rel.to_id OR EXISTS (
        SELECT 1 FROM public.publication_relations AS o
        WHERE o.publication_id = rel.from_id AND o.related_publication_id = rel.to_id AND o.id <> rel.id) THEN
        DELETE FROM public.publication_relations WHERE id = rel.id;
      ELSE
        UPDATE public.publication_relations SET publication_id = rel.from_id, related_publication_id = rel.to_id WHERE id = rel.id;
      END IF;
    END LOOP;
  END LOOP;

  -- 3. The dropped copies go, with their tags.
  IF cardinality(dropped) > 0 THEN
    DELETE FROM public.publication_tags WHERE vault_publication_id = ANY (dropped);
    DELETE FROM public.vault_publications WHERE id = ANY (dropped);
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n < cardinality(dropped) THEN
      RAISE EXCEPTION 'removing dropped vault copies: expected %, removed %', cardinality(dropped), n USING ERRCODE = '42501';
    END IF;
  END IF;

  -- 4. The other copies follow the kept paper.
  IF cardinality(repoint) > 0 THEN
    UPDATE public.vault_publications SET original_publication_id = survivor WHERE id = ANY (repoint);
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n < cardinality(repoint) THEN
      RAISE EXCEPTION 're-pointing vault copies: expected %, changed %', cardinality(repoint), n USING ERRCODE = '42501';
    END IF;
  END IF;

  -- 5. The duplicate's tags move, unless the kept paper has the same tag.
  DELETE FROM public.publication_tags AS lt
  WHERE lt.publication_id = loser
    AND EXISTS (SELECT 1 FROM public.publication_tags AS st WHERE st.publication_id = survivor AND st.tag_id = lt.tag_id);
  UPDATE public.publication_tags SET publication_id = survivor WHERE publication_id = loser;

  -- 6. Its stored pdfs move too, unless the kept paper has one from the same provider
  --    (deleting the duplicate would otherwise leave them pointing nowhere: ON DELETE SET NULL).
  DELETE FROM public.publication_pdf_assets AS la
  WHERE la.publication_id = loser
    AND EXISTS (SELECT 1 FROM public.publication_pdf_assets AS sa WHERE sa.publication_id = survivor AND sa.storage_provider = la.storage_provider);
  UPDATE public.publication_pdf_assets SET publication_id = survivor WHERE publication_id = loser;

  -- 7. The duplicate goes.
  DELETE FROM public.publications WHERE id = loser;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RAISE EXCEPTION 'deleting duplicate: the duplicate could not be deleted (permission?)' USING ERRCODE = '42501'; END IF;
END $$;

-- The bibliographic field list is a constant: callable by the signed-in users this function runs as.
GRANT EXECUTE ON FUNCTION public._fork_sync_fields() TO authenticated;
REVOKE ALL ON FUNCTION public.merge_duplicate_papers(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_papers(jsonb) TO authenticated;
