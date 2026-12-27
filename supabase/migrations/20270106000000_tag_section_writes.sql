-- Tag and section writes as single transactions (refhub-io/.netlify#102): set_paper_tags,
-- tag_papers and arrange_sections. Before, each was several requests or statements, so a failure
-- part-way left a paper with no tags, tags attached to some papers only (an attach that met a tag
-- already there added none of the others), or sections half arranged.
--
-- Like merge_duplicate_papers, they run as the caller (SECURITY INVOKER): row-level security and
-- the section owner-only trigger decide what may change. Each checks access up front, so a refusal
-- is a clear error rather than rows silently skipped, and compares row counts where RLS could
-- still skip one. Errors: 42501 no access, P0002 an item or section not in the vault, 22023 bad
-- input; the message starts with a snake_case code.

-- ─── set_paper_tags ──────────────────────────────────────────────────────────
-- Gives one paper (a vault copy or a library paper: exactly one id) exactly these tags; returns
-- the tags it ends with, sorted.
CREATE OR REPLACE FUNCTION public.set_paper_tags(
  p_vault_publication_id uuid DEFAULT NULL,
  p_publication_id uuid DEFAULT NULL,
  p_tag_ids uuid[] DEFAULT '{}'
)
RETURNS uuid[]
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  wanted uuid[] := ARRAY(SELECT DISTINCT t FROM unnest(coalesce(p_tag_ids, '{}')) AS t WHERE t IS NOT NULL);
  result uuid[];
BEGIN
  IF (p_vault_publication_id IS NULL) = (p_publication_id IS NULL) THEN
    RAISE EXCEPTION 'invalid_paper: give exactly one of a vault copy or a library paper' USING ERRCODE = '22023';
  END IF;
  IF p_vault_publication_id IS NOT NULL AND NOT public.publication_tag_vault_paper_writable(p_vault_publication_id)
     OR p_publication_id IS NOT NULL AND NOT public.publication_tag_canonical_writable(p_publication_id) THEN
    RAISE EXCEPTION 'insufficient_access: you can''t change this paper''s tags' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(wanted) AS t
             WHERE NOT public.publication_tag_tag_allowed(t, p_vault_publication_id, p_publication_id)) THEN
    RAISE EXCEPTION 'invalid_tags: a tag isn''t one this paper can have' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.publication_tags AS pt
  WHERE (p_vault_publication_id IS NOT NULL AND pt.vault_publication_id = p_vault_publication_id
         OR p_publication_id IS NOT NULL AND pt.publication_id = p_publication_id)
    AND NOT (pt.tag_id = ANY (wanted));

  INSERT INTO public.publication_tags (vault_publication_id, publication_id, tag_id)
  SELECT p_vault_publication_id, p_publication_id, t FROM unnest(wanted) AS t
  ON CONFLICT DO NOTHING;

  SELECT coalesce(array_agg(pt.tag_id ORDER BY pt.tag_id), '{}') INTO result
  FROM public.publication_tags AS pt
  WHERE p_vault_publication_id IS NOT NULL AND pt.vault_publication_id = p_vault_publication_id
     OR p_publication_id IS NOT NULL AND pt.publication_id = p_publication_id;
  IF result IS DISTINCT FROM ARRAY(SELECT t FROM unnest(wanted) AS t ORDER BY t) THEN
    RAISE EXCEPTION 'insufficient_access: not every tag could be set' USING ERRCODE = '42501';
  END IF;
  RETURN result;
END;
$$;

-- ─── tag_papers ──────────────────────────────────────────────────────────────
-- Adds and removes tags across up to 50 of a vault's papers. Tags to add come as ids (the vault's)
-- or names: a name matches the vault's tag in any case, trimmed, and one the vault lacks is made
-- there, owned by the caller. Adding a tag a paper has already is not an error.
CREATE OR REPLACE FUNCTION public.tag_papers(
  p_vault_id uuid,
  p_item_ids uuid[],
  p_add uuid[] DEFAULT '{}',
  p_add_names text[] DEFAULT '{}',
  p_remove uuid[] DEFAULT '{}'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_items uuid[] := coalesce(p_item_ids, '{}');
  v_add_ids uuid[] := ARRAY(SELECT DISTINCT t FROM unnest(coalesce(p_add, '{}')) AS t WHERE t IS NOT NULL);
  v_remove_ids uuid[] := ARRAY(SELECT DISTINCT t FROM unnest(coalesce(p_remove, '{}')) AS t WHERE t IS NOT NULL);
  v_names text[];
  v_created jsonb := '[]';
  v_name text;
  v_tag_id uuid;
  v_added int := 0;
  v_removed int := 0;
BEGIN
  -- Names: trimmed, one per lowercase form, first spelling kept.
  SELECT coalesce(array_agg(n ORDER BY first_at), '{}') INTO v_names
  FROM (SELECT DISTINCT ON (lower(btrim(n))) btrim(n) AS n, ord AS first_at
        FROM unnest(coalesce(p_add_names, '{}')) WITH ORDINALITY AS x(n, ord)
        WHERE btrim(coalesce(n, '')) <> ''
        ORDER BY lower(btrim(n)), ord) AS d;

  IF NOT public.user_can_access_vault(p_vault_id, 'editor') THEN
    RAISE EXCEPTION 'insufficient_access: you can''t tag this vault''s papers' USING ERRCODE = '42501';
  END IF;
  IF cardinality(v_items) = 0 OR cardinality(v_items) > 50 THEN
    RAISE EXCEPTION 'invalid_items: give 1 to 50 papers' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(DISTINCT i) FROM unnest(v_items) AS i) <> cardinality(v_items) OR array_position(v_items, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'invalid_items: a paper is given twice' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_add_ids) + cardinality(v_names) > 10 OR cardinality(v_remove_ids) > 10 THEN
    RAISE EXCEPTION 'invalid_tags: at most 10 tags to add and 10 to remove' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.vault_publications AS vp WHERE vp.id = ANY (v_items) AND vp.vault_id = p_vault_id) <> cardinality(v_items) THEN
    RAISE EXCEPTION 'item_not_found: a paper isn''t in this vault' USING ERRCODE = 'P0002';
  END IF;
  IF (SELECT count(*) FROM public.tags AS t WHERE t.id = ANY (v_add_ids || v_remove_ids) AND t.vault_id = p_vault_id)
     <> (SELECT count(DISTINCT x) FROM unnest(v_add_ids || v_remove_ids) AS x) THEN
    RAISE EXCEPTION 'invalid_tags: a tag isn''t this vault''s' USING ERRCODE = '22023';
  END IF;

  FOREACH v_name IN ARRAY v_names LOOP
    SELECT t.id INTO v_tag_id FROM public.tags AS t
    WHERE t.vault_id = p_vault_id AND lower(btrim(t.name)) = lower(v_name)
    ORDER BY t.created_at LIMIT 1;
    IF v_tag_id IS NULL THEN
      INSERT INTO public.tags (user_id, vault_id, name) VALUES ((SELECT auth.uid()), p_vault_id, v_name) RETURNING id INTO v_tag_id;
      v_created := v_created || jsonb_build_array(jsonb_build_object('id', v_tag_id, 'name', v_name));
    END IF;
    IF NOT v_tag_id = ANY (v_add_ids) THEN v_add_ids := v_add_ids || v_tag_id; END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM unnest(v_add_ids) AS a WHERE a = ANY (v_remove_ids)) THEN
    RAISE EXCEPTION 'invalid_tags: a tag is both added and removed' USING ERRCODE = '22023';
  END IF;

  IF cardinality(v_remove_ids) > 0 THEN
    DELETE FROM public.publication_tags AS pt
    WHERE pt.vault_publication_id = ANY (v_items) AND pt.tag_id = ANY (v_remove_ids);
    GET DIAGNOSTICS v_removed = ROW_COUNT;
  END IF;

  IF cardinality(v_add_ids) > 0 THEN
    INSERT INTO public.publication_tags (vault_publication_id, publication_id, tag_id)
    SELECT i, NULL, a FROM unnest(v_items) AS i CROSS JOIN unnest(v_add_ids) AS a
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_added = ROW_COUNT;
    IF (SELECT count(*) FROM public.publication_tags AS pt WHERE pt.vault_publication_id = ANY (v_items) AND pt.tag_id = ANY (v_add_ids))
       <> cardinality(v_items) * cardinality(v_add_ids) THEN
      RAISE EXCEPTION 'insufficient_access: not every tag could be added' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'item_ids', to_jsonb(v_items),
    'added_tag_ids', to_jsonb(v_add_ids),
    'removed_tag_ids', to_jsonb(v_remove_ids),
    'created', v_created,
    'links_added', v_added,
    'links_removed', v_removed
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_paper_tags(uuid, uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_paper_tags(uuid, uuid, uuid[]) TO authenticated;
REVOKE ALL ON FUNCTION public.tag_papers(uuid, uuid[], uuid[], text[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tag_papers(uuid, uuid[], uuid[], text[], uuid[]) TO authenticated;
