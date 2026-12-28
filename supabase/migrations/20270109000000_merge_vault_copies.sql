-- Merge two copies of a paper inside one vault, in one transaction (engineering rule 2).
--
-- find_duplicates in a vault (src/lib/dupeMerge.ts) finds two copies of the same paper there. This
-- keeps one and folds the other into it:
--   - the kept copy takes the chosen bibliographic fields (copy_patch; other keys are ignored);
--   - notes: both, the kept copy's first, the other's after a divider when they differ;
--   - star: starred if either was; reading state: the furthest along (unread < skimmed < read);
--   - section and featuring: the kept copy's, else the other's;
--   - tags and links move to the kept copy (each once; a link between the two goes);
--   - stored pdfs move too, unless the kept copy has one from the same provider;
--   - the other copy goes.
-- With "also merge in all_papers" (p_plan.library, buildMergePlan's plan for the two library papers
-- behind the copies), merge_duplicate_papers() then runs in the same transaction: it all happens or
-- none of it does.
--
-- It runs as the caller (SECURITY INVOKER): row-level security decides who may (the vault's owner
-- and editors; library papers only their owner's). A step that changes fewer rows than planned
-- raises, and everything rolls back.
--
-- p_plan: { vault_id, keep_copy_id, drop_copy_id, copy_patch?, library? }
CREATE OR REPLACE FUNCTION public.merge_vault_copies(p_plan jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v uuid := (p_plan ->> 'vault_id')::uuid;
  keep uuid := (p_plan ->> 'keep_copy_id')::uuid;
  drop_ uuid := (p_plan ->> 'drop_copy_id')::uuid;
  patch jsonb := COALESCE(p_plan -> 'copy_patch', '{}'::jsonb);
  k public.vault_publications;
  d public.vault_publications;
  sets text[];
  rel record;
  n int;
  rank_ constant text[] := ARRAY['unread', 'skimmed', 'read'];
BEGIN
  IF keep IS NULL OR drop_ IS NULL OR keep = drop_ THEN
    RAISE EXCEPTION 'invalid_plan: a merge needs two different copies' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO k FROM public.vault_publications WHERE id = keep;
  SELECT * INTO d FROM public.vault_publications WHERE id = drop_;
  IF k.id IS NULL OR d.id IS NULL THEN
    RAISE EXCEPTION 'merging copies: a copy could not be read (permission?)' USING ERRCODE = '42501';
  END IF;
  IF k.vault_id <> v OR d.vault_id <> v THEN
    RAISE EXCEPTION 'invalid_plan: both copies must be in the same vault' USING ERRCODE = '22023';
  END IF;

  -- 1. The kept copy takes the chosen bibliographic fields, then the combined annotations.
  sets := ARRAY(SELECT format('%1$I = r.%1$I', key) FROM jsonb_object_keys(patch) AS key WHERE key = ANY (public._fork_sync_fields()));
  IF cardinality(sets) > 0 THEN
    EXECUTE format('UPDATE public.vault_publications AS p SET %s FROM jsonb_populate_record(NULL::public.vault_publications, $1) AS r WHERE p.id = $2',
      array_to_string(sets, ', ')) USING patch, keep;
  END IF;
  UPDATE public.vault_publications SET
    notes = CASE
      WHEN NULLIF(btrim(COALESCE(d.notes, '')), '') IS NULL OR btrim(COALESCE(k.notes, '')) = btrim(d.notes) THEN k.notes
      WHEN NULLIF(btrim(COALESCE(k.notes, '')), '') IS NULL THEN d.notes
      ELSE k.notes || E'\n\n---\n\n' || d.notes END,
    important = COALESCE(k.important, false) OR COALESCE(d.important, false),
    reading_state = CASE WHEN array_position(rank_, d.reading_state) > array_position(rank_, k.reading_state) THEN d.reading_state ELSE k.reading_state END,
    section_id = COALESCE(k.section_id, d.section_id),
    section_position = CASE WHEN k.section_id IS NULL AND d.section_id IS NOT NULL THEN d.section_position ELSE k.section_position END,
    featured = COALESCE(k.featured, false) OR COALESCE(d.featured, false),
    featured_note = COALESCE(NULLIF(k.featured_note, ''), d.featured_note)
  WHERE id = keep;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RAISE EXCEPTION 'merging copies: the kept copy could not be changed (permission?)' USING ERRCODE = '42501'; END IF;

  -- 2. Tags move to the kept copy, each once.
  DELETE FROM public.publication_tags AS dt
  WHERE dt.vault_publication_id = drop_
    AND EXISTS (SELECT 1 FROM public.publication_tags AS kt WHERE kt.vault_publication_id = keep AND kt.tag_id = dt.tag_id);
  UPDATE public.publication_tags SET vault_publication_id = keep WHERE vault_publication_id = drop_;

  -- 3. Links move to the kept copy; one between the two, or one the kept copy already has, goes.
  FOR rel IN
    SELECT pr.id,
      CASE WHEN pr.publication_id = drop_ THEN keep ELSE pr.publication_id END AS from_id,
      CASE WHEN pr.related_publication_id = drop_ THEN keep ELSE pr.related_publication_id END AS to_id
    FROM public.publication_relations AS pr
    WHERE pr.publication_id = drop_ OR pr.related_publication_id = drop_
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

  -- 4. Stored pdfs move, unless the kept copy has one from the same provider.
  DELETE FROM public.publication_pdf_assets AS da
  WHERE da.vault_publication_id = drop_
    AND EXISTS (SELECT 1 FROM public.publication_pdf_assets AS ka WHERE ka.vault_publication_id = keep AND ka.storage_provider = da.storage_provider);
  UPDATE public.publication_pdf_assets SET vault_publication_id = keep WHERE vault_publication_id = drop_;

  -- 5. The other copy goes.
  DELETE FROM public.vault_publications WHERE id = drop_;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RAISE EXCEPTION 'merging copies: the other copy could not be removed (permission?)' USING ERRCODE = '42501'; END IF;

  -- 6. "Also merge in all_papers": the library papers behind the copies, in the same transaction.
  IF p_plan ? 'library' AND jsonb_typeof(p_plan -> 'library') = 'object' THEN
    PERFORM public.merge_duplicate_papers(p_plan -> 'library');
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.merge_vault_copies(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_vault_copies(jsonb) TO authenticated;
