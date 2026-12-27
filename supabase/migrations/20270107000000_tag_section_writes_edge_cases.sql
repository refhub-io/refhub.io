-- Edge cases in the tag and section write functions (20270106000000_tag_section_writes.sql), found
-- in review; the signatures are unchanged.
--  - Overlapping calls on one vault queue: each takes the vault's write lock (an advisory lock held
--    to the end of the transaction; a library paper's own lock for set_paper_tags), so two can't
--    deadlock or both create a tag whose names differ only in case. Inserts go in sorted order.
--  - tag_papers: a tag made meanwhile by a plain tag create (unique violation) is used, not an error.
--  - A missing (null) paper id says so, rather than "given twice".
--  - arrange_sections: ids that aren't uuids and fields of the wrong JSON type are bad input (22023),
--    not a raw cast error or quietly kept; sections can be removed without listing any; papers of a
--    removed section leave at position 0 and count as emptied.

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
  -- One writer at a time per vault (a vault copy) or per paper (a library paper), so overlapping
  -- calls queue instead of deadlocking.
  PERFORM pg_advisory_xact_lock(hashtextextended(coalesce(
    'refhub:vault-writes:' || (SELECT vp.vault_id FROM public.vault_publications AS vp WHERE vp.id = p_vault_publication_id),
    'refhub:paper-writes:' || coalesce(p_publication_id, p_vault_publication_id)), 0));
  IF EXISTS (SELECT 1 FROM unnest(wanted) AS t
             WHERE NOT public.publication_tag_tag_allowed(t, p_vault_publication_id, p_publication_id)) THEN
    RAISE EXCEPTION 'invalid_tags: a tag isn''t one this paper can have' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.publication_tags AS pt
  WHERE (p_vault_publication_id IS NOT NULL AND pt.vault_publication_id = p_vault_publication_id
         OR p_publication_id IS NOT NULL AND pt.publication_id = p_publication_id)
    AND NOT (pt.tag_id = ANY (wanted));

  INSERT INTO public.publication_tags (vault_publication_id, publication_id, tag_id)
  SELECT p_vault_publication_id, p_publication_id, t FROM unnest(wanted) AS t ORDER BY t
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
  -- user_can_access_vault doesn't look at archiving; the tag policies do, and would skip rows quietly.
  IF EXISTS (SELECT 1 FROM public.vaults AS v WHERE v.id = p_vault_id AND v.archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'insufficient_access: the vault is archived' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('refhub:vault-writes:' || p_vault_id, 0));
  IF cardinality(v_items) = 0 OR cardinality(v_items) > 50 THEN
    RAISE EXCEPTION 'invalid_items: give 1 to 50 papers' USING ERRCODE = '22023';
  END IF;
  IF array_position(v_items, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'invalid_items: a paper id is missing' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(DISTINCT i) FROM unnest(v_items) AS i) <> cardinality(v_items) THEN
    RAISE EXCEPTION 'invalid_items: a paper is given twice' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_add_ids) + cardinality(v_names) > 10 OR cardinality(v_remove_ids) > 10 THEN
    RAISE EXCEPTION 'invalid_tags: at most 10 tags to add and 10 to remove' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.vault_publications AS vp WHERE vp.id = ANY (v_items) AND vp.vault_id = p_vault_id) <> cardinality(v_items) THEN
    RAISE EXCEPTION 'item_not_found: a paper isn''t in this vault' USING ERRCODE = 'P0002';
  END IF;
  -- Tags to add must be the vault's. Tags to remove needn't be: removing is limited to these papers,
  -- so a personal tag, or one deleted since, comes off or is simply not there.
  IF (SELECT count(*) FROM public.tags AS t WHERE t.id = ANY (v_add_ids) AND t.vault_id = p_vault_id) <> cardinality(v_add_ids) THEN
    RAISE EXCEPTION 'invalid_tags: a tag isn''t this vault''s' USING ERRCODE = '22023';
  END IF;

  FOREACH v_name IN ARRAY v_names LOOP
    SELECT t.id INTO v_tag_id FROM public.tags AS t
    WHERE t.vault_id = p_vault_id AND lower(btrim(t.name)) = lower(v_name)
    ORDER BY t.created_at LIMIT 1;
    IF v_tag_id IS NULL THEN
      BEGIN
        INSERT INTO public.tags (user_id, vault_id, name) VALUES ((SELECT auth.uid()), p_vault_id, v_name) RETURNING id INTO v_tag_id;
        v_created := v_created || jsonb_build_array(jsonb_build_object('id', v_tag_id, 'name', v_name));
      EXCEPTION WHEN unique_violation THEN
        -- Made meanwhile by a write that doesn't take the vault's lock (a plain tag create): use it.
        SELECT t.id INTO v_tag_id FROM public.tags AS t WHERE t.vault_id = p_vault_id AND t.name = v_name;
      END;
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
    SELECT i, NULL, a FROM unnest(v_items) AS i CROSS JOIN unnest(v_add_ids) AS a ORDER BY i, a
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

-- ─── arrange_sections ────────────────────────────────────────────────────────
-- The vault owner's sections in one go. p_sections lists sections in their new order, each
-- { section_id?, name, description?, item_ids? }: one with no id is made; one with an id is the
-- vault's, renamed (and described when "description" is given). With item_ids, those papers are
-- filed there in that order and the section's other papers leave it; without, its papers stay.
-- Sections in p_remove_section_ids are deleted; sections not mentioned at all keep their order
-- after the listed ones. At most 12 sections and 300 papers; with sections to remove, none need be listed.
CREATE OR REPLACE FUNCTION public.arrange_sections(
  p_vault_id uuid,
  p_sections jsonb,
  p_remove_section_ids uuid[] DEFAULT '{}'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_remove uuid[] := ARRAY(SELECT DISTINCT r FROM unnest(coalesce(p_remove_section_ids, '{}')) AS r WHERE r IS NOT NULL);
  v_ids uuid[] := '{}';
  v_entry record;
  v_id uuid;
  v_count int;
  v_placed int := 0;
  v_emptied int := 0;
  v_removed int := 0;
  v_items uuid[];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.vaults AS v
                 WHERE v.id = p_vault_id AND v.user_id = (SELECT auth.uid()) AND v.archived_at IS NULL) THEN
    RAISE EXCEPTION 'insufficient_access: only the vault''s owner can arrange its sections' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('refhub:vault-writes:' || p_vault_id, 0));
  IF jsonb_typeof(p_sections) IS DISTINCT FROM 'array' OR jsonb_array_length(p_sections) > 12 THEN
    RAISE EXCEPTION 'invalid_sections: give at most 12 sections' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_sections) = 0 AND cardinality(v_remove) = 0 THEN
    RAISE EXCEPTION 'invalid_sections: give sections to arrange or to remove' USING ERRCODE = '22023';
  END IF;
  -- Every entry an object; section_id a uuid string; name a string; description a string or null;
  -- item_ids an array of uuid strings (null entries are caught below as missing ids).
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_sections) AS e(x)
    WHERE jsonb_typeof(x) <> 'object'
       OR (x ? 'section_id' AND jsonb_typeof(x -> 'section_id') <> 'null'
           AND (jsonb_typeof(x -> 'section_id') <> 'string' OR NOT (x ->> 'section_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))
       OR jsonb_typeof(x -> 'name') IS DISTINCT FROM 'string'
       OR (x ? 'description' AND jsonb_typeof(x -> 'description') NOT IN ('string', 'null'))
       OR (x ? 'item_ids' AND (jsonb_typeof(x -> 'item_ids') <> 'array' OR EXISTS (
             SELECT 1 FROM jsonb_array_elements(x -> 'item_ids') AS i(v)
             WHERE jsonb_typeof(v) <> 'null'
               AND (jsonb_typeof(v) <> 'string' OR NOT (v #>> '{}') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))))
  ) THEN
    RAISE EXCEPTION 'invalid_sections: each section is { section_id?, name, description?, item_ids? } with uuid ids' USING ERRCODE = '22023';
  END IF;

  CREATE TEMP TABLE _arrange ON COMMIT DROP AS
  SELECT (e.ord - 1)::int AS pos,
         nullif(e.x ->> 'section_id', '')::uuid AS section_id,
         btrim(coalesce(e.x ->> 'name', '')) AS name,
         e.x ? 'description' AS has_description,
         e.x ->> 'description' AS description,
         CASE WHEN e.x ? 'item_ids'
              THEN ARRAY(SELECT i::uuid FROM jsonb_array_elements_text(e.x -> 'item_ids') AS i) END AS item_ids
  FROM jsonb_array_elements(p_sections) WITH ORDINALITY AS e(x, ord);

  IF EXISTS (SELECT 1 FROM _arrange WHERE name = '') THEN
    RAISE EXCEPTION 'invalid_sections: every section needs a name' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(section_id) <> count(DISTINCT section_id) FROM _arrange)
     OR EXISTS (SELECT 1 FROM _arrange WHERE section_id = ANY (v_remove)) THEN
    RAISE EXCEPTION 'invalid_sections: a section is listed twice, or both kept and removed' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(array_agg(i), '{}') INTO v_items FROM _arrange, unnest(item_ids) AS i;
  IF array_position(v_items, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'invalid_items: a paper id is missing' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_items) > 300 THEN
    RAISE EXCEPTION 'invalid_items: at most 300 papers across the sections' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(DISTINCT i) FROM unnest(v_items) AS i) <> cardinality(v_items) THEN
    RAISE EXCEPTION 'invalid_items: a paper is given twice' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.vault_sections AS s
      WHERE s.vault_id = p_vault_id AND (s.id IN (SELECT section_id FROM _arrange) OR s.id = ANY (v_remove)))
     <> (SELECT count(section_id) FROM _arrange) + cardinality(v_remove) THEN
    RAISE EXCEPTION 'section_not_found: a section isn''t in this vault' USING ERRCODE = 'P0002';
  END IF;
  IF (SELECT count(*) FROM public.vault_publications AS vp WHERE vp.id = ANY (v_items) AND vp.vault_id = p_vault_id) <> cardinality(v_items) THEN
    RAISE EXCEPTION 'item_not_found: a paper isn''t in this vault' USING ERRCODE = 'P0002';
  END IF;

  -- Sections, in the listed order.
  FOR v_entry IN SELECT * FROM _arrange ORDER BY pos LOOP
    IF v_entry.section_id IS NULL THEN
      INSERT INTO public.vault_sections (vault_id, name, description, position)
      VALUES (p_vault_id, v_entry.name, v_entry.description, v_entry.pos) RETURNING id INTO v_id;
    ELSE
      UPDATE public.vault_sections AS s
      SET name = v_entry.name, position = v_entry.pos,
          description = CASE WHEN v_entry.has_description THEN v_entry.description ELSE s.description END
      WHERE s.id = v_entry.section_id AND s.vault_id = p_vault_id;
      GET DIAGNOSTICS v_count = ROW_COUNT;
      IF v_count <> 1 THEN RAISE EXCEPTION 'insufficient_access: a section could not be changed' USING ERRCODE = '42501'; END IF;
      v_id := v_entry.section_id;
    END IF;
    UPDATE _arrange SET section_id = v_id WHERE pos = v_entry.pos;
    v_ids := v_ids || v_id;
  END LOOP;

  -- Sections not mentioned keep their order, after the listed ones.
  UPDATE public.vault_sections AS s SET position = cardinality(v_ids) + o.rank - 1
  FROM (SELECT s2.id, row_number() OVER (ORDER BY s2.position, s2.name, s2.id) AS rank
        FROM public.vault_sections AS s2
        WHERE s2.vault_id = p_vault_id AND NOT (s2.id = ANY (v_ids)) AND NOT (s2.id = ANY (v_remove))) AS o
  WHERE s.id = o.id;

  -- Papers: those of a listed section (with item_ids) or a removed one that aren't listed anywhere
  -- leave it, at position 0; listed papers are filed.
  UPDATE public.vault_publications AS vp SET section_id = NULL, section_position = 0
  WHERE vp.vault_id = p_vault_id
    AND (vp.section_id IN (SELECT section_id FROM _arrange WHERE item_ids IS NOT NULL) OR vp.section_id = ANY (v_remove))
    AND NOT (vp.id = ANY (v_items));
  GET DIAGNOSTICS v_emptied = ROW_COUNT;

  UPDATE public.vault_publications AS vp SET section_id = f.section_id, section_position = f.position
  FROM (SELECT a.section_id, (i.ord - 1)::int AS position, i.id
        FROM _arrange AS a, unnest(a.item_ids) WITH ORDINALITY AS i(id, ord)
        ORDER BY i.id) AS f
  WHERE vp.id = f.id AND vp.vault_id = p_vault_id;
  GET DIAGNOSTICS v_placed = ROW_COUNT;
  IF v_placed <> cardinality(v_items) THEN
    RAISE EXCEPTION 'insufficient_access: not every paper could be filed' USING ERRCODE = '42501';
  END IF;

  IF cardinality(v_remove) > 0 THEN
    DELETE FROM public.vault_sections AS s WHERE s.id = ANY (v_remove) AND s.vault_id = p_vault_id;
    GET DIAGNOSTICS v_removed = ROW_COUNT;
    IF v_removed <> cardinality(v_remove) THEN
      RAISE EXCEPTION 'insufficient_access: not every section could be removed' USING ERRCODE = '42501';
    END IF;
  END IF;

  DROP TABLE _arrange;
  RETURN jsonb_build_object('section_ids', to_jsonb(v_ids), 'placed', v_placed, 'emptied', v_emptied, 'removed', v_removed);
END;
$$;

REVOKE ALL ON FUNCTION public.set_paper_tags(uuid, uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_paper_tags(uuid, uuid, uuid[]) TO authenticated;
REVOKE ALL ON FUNCTION public.tag_papers(uuid, uuid[], uuid[], text[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tag_papers(uuid, uuid[], uuid[], text[], uuid[]) TO authenticated;
REVOKE ALL ON FUNCTION public.arrange_sections(uuid, jsonb, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.arrange_sections(uuid, jsonb, uuid[]) TO authenticated;
