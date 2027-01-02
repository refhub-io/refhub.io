-- Merging duplicates: when both sides have a stored pdf, the person picks which to keep (#558).
-- merge_vault_copies takes take_drop_pdf, merge_duplicate_papers take_loser_pdf: true keeps the
-- merged-away side's pdf in place of the kept side's. Without the flag nothing changes (the kept
-- side's pdf stays, as before), so a web app from before this migration still works. Only the asset
-- rows change; the files stay in the person's drive. Both functions are otherwise as they were
-- (20270102000000_merge_duplicate_papers.sql, 20270109000000_merge_vault_copies.sql).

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

  -- 6. Its stored pdfs move too (deleting the duplicate would otherwise leave them pointing nowhere:
  --    ON DELETE SET NULL). Where both papers have one from the same provider, the person picked:
  --    take_loser_pdf keeps the duplicate's and the kept paper's goes; without it the kept paper's stays.
  --    Only the rows go: the files stay in the person's drive.
  IF COALESCE((p_plan ->> 'take_loser_pdf')::boolean, false) THEN
    DELETE FROM public.publication_pdf_assets AS sa
    WHERE sa.publication_id = survivor
      AND EXISTS (SELECT 1 FROM public.publication_pdf_assets AS la WHERE la.publication_id = loser AND la.storage_provider = sa.storage_provider);
  END IF;
  DELETE FROM public.publication_pdf_assets AS la
  WHERE la.publication_id = loser
    AND EXISTS (SELECT 1 FROM public.publication_pdf_assets AS sa WHERE sa.publication_id = survivor AND sa.storage_provider = la.storage_provider);
  UPDATE public.publication_pdf_assets SET publication_id = survivor WHERE publication_id = loser;

  -- 7. The duplicate goes.
  DELETE FROM public.publications WHERE id = loser;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RAISE EXCEPTION 'deleting duplicate: the duplicate could not be deleted (permission?)' USING ERRCODE = '42501'; END IF;
END $$;

REVOKE ALL ON FUNCTION public.merge_duplicate_papers(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_papers(jsonb) TO authenticated;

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

  -- 4. Stored pdfs move. Where both copies have one from the same provider, the person picked:
  --    take_drop_pdf keeps the dropped copy's and the kept copy's goes; without it the kept copy's
  --    stays. Only the rows go: the files stay in the person's drive.
  IF COALESCE((p_plan ->> 'take_drop_pdf')::boolean, false) THEN
    DELETE FROM public.publication_pdf_assets AS ka
    WHERE ka.vault_publication_id = keep
      AND EXISTS (SELECT 1 FROM public.publication_pdf_assets AS da WHERE da.vault_publication_id = drop_ AND da.storage_provider = ka.storage_provider);
  END IF;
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
