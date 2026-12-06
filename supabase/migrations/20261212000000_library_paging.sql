-- Paging "all papers" on the server (#295, step 2b). get_library() returns your whole library and
-- the browser builds its list (src/lib/publicationAggregate.ts buildAllPublications), then searches,
-- filters and sorts it. These functions build the same list here and page it, with the rules of
-- the vault functions (20261210000000_vault_paging.sql): paper_filter_matches, paper_search_matches.
--
-- The list's entries, as buildAllPublications makes them:
-- - each of your readable library papers (publications), its empty display fields filled from its
--   vault copies, newest copy first;
-- - for a library paper you can't read (a copy in a vault shared with you), its newest copy stands in,
--   under the copy's id, filled from the other copies;
-- - a copy with no library paper, as itself.
-- An entry's tags are those on its library paper and on any of its copies; its vaults, those of its
-- copies.
--
-- SECURITY INVOKER: row-level security decides what you can read, as for get_library().

-- `base` with each empty display field filled from the first of `others` that has it
-- (mergeMissingDisplayMetadata, applied copy by copy). Empty: missing, blank text or an empty list
-- (hasDisplayValue). One merge of the missing fields, not a
-- jsonb_set per field, and the emptiness test written out rather than called: each call of a
-- function with its own search_path costs a settings change, tens of thousands of them per library.
-- For the same reason this one has no search_path of its own: it calls only built-in functions,
-- which resolve from pg_catalog first. That took the 900-paper library from 340 to 230 ms.
CREATE OR REPLACE FUNCTION public.fill_display_fields(base jsonb, others jsonb[])
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT base || COALESCE((
    SELECT jsonb_object_agg(missing.field, missing.value)
    FROM (
      SELECT f.field,
             (SELECT o.row->f.field FROM unnest(others) WITH ORDINALITY AS o(row, n)
              WHERE NOT (o.row->f.field IS NULL OR jsonb_typeof(o.row->f.field) = 'null'
                     OR (jsonb_typeof(o.row->f.field) = 'string' AND btrim(o.row->f.field #>> '{}') = '')
                     OR (jsonb_typeof(o.row->f.field) = 'array' AND jsonb_array_length(o.row->f.field) = 0)) ORDER BY o.n LIMIT 1) AS value
      FROM unnest(ARRAY['title', 'authors', 'year', 'journal', 'volume', 'issue', 'pages', 'doi',
        'url', 'abstract', 'pdf_url', 'bibtex_key', 'publication_type', 'booktitle', 'chapter', 'edition',
        'editor', 'howpublished', 'institution', 'number', 'organization', 'publisher', 'school', 'series',
        'type', 'eid', 'isbn', 'issn', 'keywords']) AS f(field)
      WHERE (base->f.field IS NULL OR jsonb_typeof(base->f.field) = 'null'
                     OR (jsonb_typeof(base->f.field) = 'string' AND btrim(base->f.field #>> '{}') = '')
                     OR (jsonb_typeof(base->f.field) = 'array' AND jsonb_array_length(base->f.field) = 0))
    ) AS missing
    WHERE missing.value IS NOT NULL), '{}'::jsonb);
$$;

-- The caller's "all papers" entries. `paper` is the entry's row as jsonb (a publications row, or a
-- vault_publications row for a stand-in or a vault-only copy), `is_library_record` tells which.
-- Copies are grouped once per library paper (or per vault-only copy), so this stays linear.
CREATE OR REPLACE FUNCTION public.library_entries()
RETURNS TABLE (entry_id uuid, paper jsonb, is_library_record boolean, copy_ids uuid[], vault_ids uuid[], tag_ids uuid[])
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
-- The planner misestimates the in-query groups and picked a nested loop over them for every
-- library paper: 540 of 565 ms on a 900-paper library. Hash joins take about 25 ms.
SET enable_nestloop = off
AS $$
DECLARE
  me uuid := auth.uid();
  my_email text := auth.email();
  vault_list uuid[];
  copy_list uuid[];
  library_list uuid[];
BEGIN
  SELECT COALESCE(array_agg(mine.id), '{}') INTO vault_list FROM (
    SELECT v.id FROM public.vaults AS v WHERE v.user_id = me
    UNION SELECT s.vault_id FROM public.vault_shares AS s WHERE s.shared_with_user_id = me
    UNION SELECT s.vault_id FROM public.vault_shares AS s WHERE s.shared_with_email = my_email
  ) AS mine;
  SELECT COALESCE(array_agg(vp.id), '{}') INTO copy_list FROM public.vault_publications AS vp WHERE vp.vault_id = ANY (vault_list);
  SELECT COALESCE(array_agg(readable.id), '{}') INTO library_list FROM (
    SELECT p.id FROM public.publications AS p WHERE p.user_id = me
    UNION
    SELECT p.id FROM public.publications AS p
    WHERE p.id IN (SELECT vp.original_publication_id FROM public.vault_publications AS vp WHERE vp.id = ANY (copy_list))
  ) AS readable;

  RETURN QUERY
  WITH copies AS MATERIALIZED (
    -- Keyed by the library paper they copy, or by themselves when they copy none.
    SELECT vp.id, vp.vault_id, vp.original_publication_id, COALESCE(vp.original_publication_id, vp.id) AS key,
           to_jsonb(vp) AS row, vp.created_at
    FROM public.vault_publications AS vp
    WHERE vp.id = ANY (copy_list)
  ),
  groups AS MATERIALIZED (
    -- In get_library()'s order: newest first, then id. The first copy stands in and fills first.
    SELECT c.key,
           bool_or(c.original_publication_id IS NOT NULL) AS copies_a_paper,
           array_agg(c.row ORDER BY c.created_at DESC, c.id) AS rows,
           array_agg(c.id ORDER BY c.created_at DESC, c.id) AS ids,
           array_agg(DISTINCT c.vault_id) AS vaults
    FROM copies AS c GROUP BY c.key
  ),
  tag_keys AS MATERIALIZED (
    -- Each tag link, under the key of the entry it belongs to.
    SELECT DISTINCT COALESCE(c.key, pt.publication_id) AS key, pt.tag_id
    FROM public.tag_links_for_papers(copy_list, library_list) AS pt
    LEFT JOIN copies AS c ON c.id = pt.vault_publication_id
  ),
  tags_by_key AS (
    SELECT t.key, array_agg(t.tag_id) AS tag_ids FROM tag_keys AS t GROUP BY t.key
  ),
  entries AS (
    SELECT p.id AS entry_id, public.fill_display_fields(to_jsonb(p), g.rows) AS paper, true AS is_library_record, p.id AS key
    FROM public.publications AS p LEFT JOIN groups AS g ON g.key = p.id
    WHERE p.id = ANY (library_list)
    UNION ALL
    -- A library paper the caller can't read: its newest copy stands in, filled from the others.
    -- A vault-only copy: itself.
    SELECT g.ids[1], public.fill_display_fields(g.rows[1], g.rows[2:]), false, g.key
    FROM groups AS g
    WHERE NOT (g.key = ANY (library_list))
  )
  SELECT e.entry_id, e.paper, e.is_library_record,
         COALESCE(g.ids, '{}'), COALESCE(g.vaults, '{}'), COALESCE(t.tag_ids, '{}')
  FROM entries AS e
  LEFT JOIN groups AS g ON g.key = e.key
  LEFT JOIN tags_by_key AS t ON t.key = e.key;
END;
$$;

-- One page of "all papers": { papers, tags, vaults, copies, relation_counts, total, next_cursor }.
-- `papers` are the entries' rows, each with `is_library_record`; `tags`, `vaults` and `copies` map
-- each entry id on the page to its tag ids, vault ids and copy ids. Sorting and paging as
-- list_vault_papers().
CREATE OR REPLACE FUNCTION public.list_library_papers(
  p_query text DEFAULT NULL,
  p_filters jsonb DEFAULT '[]'::jsonb,
  p_sort text DEFAULT 'created',
  p_direction text DEFAULT 'desc',
  p_after jsonb DEFAULT NULL,
  p_limit integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  key_expr text;
  key_type text;
  dir text := CASE WHEN lower(p_direction) = 'asc' THEN 'ASC' ELSE 'DESC' END;
  cmp text := CASE WHEN lower(p_direction) = 'asc' THEN '>' ELSE '<' END;
  page_size integer := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500);
  result jsonb;
  page jsonb;
  has_more boolean;
  last_row jsonb;
  all_ids uuid[];
BEGIN
  key_expr := CASE p_sort
    WHEN 'title' THEN 'COALESCE(m.paper->>''title'', '''') COLLATE "und-x-icu"'
    WHEN 'authors' THEN 'COALESCE(m.paper->''authors''->>0, '''') COLLATE "und-x-icu"'
    WHEN 'year' THEN 'COALESCE((m.paper->>''year'')::integer, 0)'
    WHEN 'journal' THEN 'COALESCE(m.paper->>''journal'', '''') COLLATE "und-x-icu"'
    WHEN 'type' THEN 'COALESCE(m.paper->>''publication_type'', '''') COLLATE "und-x-icu"'
    WHEN 'reading_state' THEN 'CASE m.paper->>''reading_state'' WHEN ''unread'' THEN 0 WHEN ''skimmed'' THEN 1 WHEN ''read'' THEN 2 ELSE 0 END'
    WHEN 'important' THEN 'COALESCE((m.paper->>''important'')::boolean, false)::integer'
    ELSE '(m.paper->>''created_at'')::timestamptz'
  END;
  key_type := CASE
    WHEN p_sort IN ('title', 'authors', 'journal', 'type') THEN 'text COLLATE "und-x-icu"'
    WHEN p_sort IN ('year', 'reading_state', 'important') THEN 'integer'
    ELSE 'timestamptz'
  END;

  -- The matches once; the page (one row more, to know whether there's a next) and the total from them.
  EXECUTE format($q$
    WITH m AS MATERIALIZED (
      SELECT e.* FROM public.library_entries() AS e
      WHERE public.paper_search_matches(e.paper, $3)
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE($4, '[]'::jsonb)) AS rule
                        WHERE NOT public.paper_filter_matches(e.paper, e.tag_ids, e.vault_ids, rule))
    ),
    rows AS (
      SELECT jsonb_build_object(
               'paper', m.paper || jsonb_build_object('is_library_record', m.is_library_record),
               'id', m.entry_id, 'copies', to_jsonb(m.copy_ids), 'vaults', to_jsonb(m.vault_ids), 'tags', to_jsonb(m.tag_ids),
               'k', (%1$s)::text) AS row,
             row_number() OVER (ORDER BY %1$s %2$s, m.entry_id %2$s) AS ord
      FROM m
      WHERE ($1::jsonb IS NULL OR ((%1$s), m.entry_id) %3$s ((($1->>'k')::%4$s), ($1->>'id')::uuid))
      ORDER BY %1$s %2$s, m.entry_id %2$s
      LIMIT $2
    )
    SELECT jsonb_build_object('page', COALESCE((SELECT jsonb_agg(row ORDER BY ord) FROM rows), '[]'::jsonb), 'total', (SELECT count(*) FROM m))
  $q$, key_expr, dir, cmp, key_type)
  INTO result
  USING p_after, page_size + 1, p_query, p_filters;

  page := result->'page';
  has_more := jsonb_array_length(page) > page_size;
  IF has_more THEN page := page - page_size; END IF;
  last_row := page->(jsonb_array_length(page) - 1);

  -- Relation counts per entry: relations touching the entry's own id or any of its copies.
  SELECT COALESCE(array_agg(DISTINCT x::uuid), '{}') INTO all_ids
    FROM jsonb_array_elements(page) AS r, LATERAL (SELECT r->>'id' AS x UNION ALL SELECT jsonb_array_elements_text(r->'copies')) AS ids;

  RETURN jsonb_build_object(
    'papers', COALESCE((SELECT jsonb_agg(r->'paper') FROM jsonb_array_elements(page) AS r), '[]'::jsonb),
    'tags', COALESCE((SELECT jsonb_object_agg(r->>'id', r->'tags') FROM jsonb_array_elements(page) AS r), '{}'::jsonb),
    'vaults', COALESCE((SELECT jsonb_object_agg(r->>'id', r->'vaults') FROM jsonb_array_elements(page) AS r), '{}'::jsonb),
    'copies', COALESCE((SELECT jsonb_object_agg(r->>'id', r->'copies') FROM jsonb_array_elements(page) AS r), '{}'::jsonb),
    'relation_counts', COALESCE((
      WITH rels AS (SELECT * FROM public.relations_for_papers(all_ids))
      SELECT jsonb_object_agg(c.entry_id, c.n) FROM (
        SELECT r->>'id' AS entry_id, count(DISTINCT rel.id) AS n
        FROM jsonb_array_elements(page) AS r
        JOIN rels AS rel ON rel.publication_id::text = r->>'id' OR rel.related_publication_id::text = r->>'id'
          OR r->'copies' ? rel.publication_id::text OR r->'copies' ? rel.related_publication_id::text
        GROUP BY 1) AS c), '{}'::jsonb),
    'total', (result->>'total')::integer,
    'next_cursor', CASE WHEN has_more THEN jsonb_build_object('k', last_row->>'k', 'id', last_row->>'id') END
  );
END;
$$;

-- Every matching entry's id: select all, export and bulk actions.
CREATE OR REPLACE FUNCTION public.library_paper_ids(p_query text DEFAULT NULL, p_filters jsonb DEFAULT '[]'::jsonb)
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT COALESCE(array_agg(e.entry_id), '{}') FROM public.library_entries() AS e
  WHERE public.paper_search_matches(e.paper, p_query)
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_filters, '[]'::jsonb)) AS rule
                    WHERE NOT public.paper_filter_matches(e.paper, e.tag_ids, e.vault_ids, rule));
$$;

-- How many entries carry each tag ({ tag_id: count }), over the whole library.
CREATE OR REPLACE FUNCTION public.library_tag_counts()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT COALESCE(jsonb_object_agg(t.tag_id, t.n), '{}'::jsonb) FROM (
    SELECT tag_id, count(*) AS n FROM public.library_entries() AS e, unnest(e.tag_ids) AS tag_id GROUP BY tag_id) AS t;
$$;

REVOKE ALL ON FUNCTION public.fill_display_fields(jsonb, jsonb[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.library_entries() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_library_papers(text, jsonb, text, text, jsonb, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.library_paper_ids(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.library_tag_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fill_display_fields(jsonb, jsonb[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_entries() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_library_papers(text, jsonb, text, text, jsonb, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_paper_ids(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_tag_counts() TO authenticated;
