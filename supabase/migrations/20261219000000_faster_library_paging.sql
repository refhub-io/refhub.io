-- The library's paging functions, faster (#295 follow-up). On the scale data's 2,010-paper library,
-- the dashboard's first page took about 1.2 s on the server, and its tag counts as long.
--
-- library_entries():
-- - reads the copies' ids and the papers they copy in one pass, and finds those papers with
--   = ANY (array): the IN (subquery) planned as a nested loop over papers x copies (250 ms);
-- - takes p_with_paper: without it, the entries carry no paper JSON (NULL). library_tag_counts and
--   library_paper_ids skip building it when there's no search or filter to test it against.
--   On the scale data: 690 ms with the paper JSON before, 480 ms now, 170 ms without it.
-- - Same rows as before: compared row for row with the old function on the scale data.
--
-- list_library_papers() also returns the page's stored Drive PDFs (pdf_assets), as
-- list_vault_papers() does: the browser fetched them in a second request after the page arrived.
--
-- Apply before the frontend that reads pdf_assets: older builds ignore the new field.

DROP FUNCTION IF EXISTS public.library_entries();

CREATE OR REPLACE FUNCTION public.library_entries(p_with_paper boolean DEFAULT true)
 RETURNS TABLE(entry_id uuid, paper jsonb, is_library_record boolean, copy_ids uuid[], vault_ids uuid[], tag_ids uuid[])
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
 SET enable_nestloop TO 'off'
AS $function$
DECLARE
  me uuid := auth.uid();
  my_email text := auth.email();
  vault_list uuid[];
  copy_list uuid[];
  original_list uuid[];
  library_list uuid[];
BEGIN
  SELECT COALESCE(array_agg(mine.id), '{}') INTO vault_list FROM (
    SELECT v.id FROM public.vaults AS v WHERE v.user_id = me
    UNION SELECT s.vault_id FROM public.vault_shares AS s WHERE s.shared_with_user_id = me
    UNION SELECT s.vault_id FROM public.vault_shares AS s WHERE s.shared_with_email = my_email
  ) AS mine;
  -- The copies, and the library papers they copy, in one pass: every read of vault_publications
  -- pays for its row-level security.
  SELECT COALESCE(array_agg(vp.id), '{}'),
         COALESCE(array_agg(DISTINCT vp.original_publication_id) FILTER (WHERE vp.original_publication_id IS NOT NULL), '{}')
    INTO copy_list, original_list
  FROM public.vault_publications AS vp WHERE vp.vault_id = ANY (vault_list);
  -- = ANY (array), not IN (subquery): the subquery made a nested loop over papers x copies.
  SELECT COALESCE(array_agg(readable.id), '{}') INTO library_list FROM (
    SELECT p.id FROM public.publications AS p WHERE p.user_id = me
    UNION
    SELECT p.id FROM public.publications AS p WHERE p.id = ANY (original_list)
  ) AS readable;

  RETURN QUERY
  WITH copies AS MATERIALIZED (
    -- Keyed by the library paper they copy, or by themselves when they copy none.
    SELECT vp.id, vp.vault_id, vp.original_publication_id, COALESCE(vp.original_publication_id, vp.id) AS key,
           CASE WHEN p_with_paper THEN to_jsonb(vp) END AS row, vp.created_at
    FROM public.vault_publications AS vp
    WHERE vp.id = ANY (copy_list)
  ),
  groups AS MATERIALIZED (
    -- Newest first, then id. The first copy stands in and fills first.
    SELECT c.key,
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
    SELECT p.id AS entry_id,
           CASE WHEN p_with_paper THEN public.fill_display_fields(to_jsonb(p), g.rows) END AS paper,
           true AS is_library_record, p.id AS key
    FROM public.publications AS p LEFT JOIN groups AS g ON g.key = p.id
    WHERE p.id = ANY (library_list)
    UNION ALL
    -- A library paper the caller can't read: its newest copy stands in, filled from the others.
    -- A vault-only copy: itself.
    SELECT g.ids[1], CASE WHEN p_with_paper THEN public.fill_display_fields(g.rows[1], g.rows[2:]) END, false, g.key
    FROM groups AS g
    WHERE NOT (g.key = ANY (library_list))
  )
  SELECT e.entry_id, e.paper, e.is_library_record,
         COALESCE(g.ids, '{}'), COALESCE(g.vaults, '{}'), COALESCE(t.tag_ids, '{}')
  FROM entries AS e
  LEFT JOIN groups AS g ON g.key = e.key
  LEFT JOIN tags_by_key AS t ON t.key = e.key;
END;
$function$;
REVOKE ALL ON FUNCTION public.library_entries(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.library_entries(boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_library_papers(p_query text DEFAULT NULL::text, p_filters jsonb DEFAULT '[]'::jsonb, p_sort text DEFAULT 'created'::text, p_direction text DEFAULT 'desc'::text, p_after jsonb DEFAULT NULL::jsonb, p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
  page_ids uuid[];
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
  SELECT COALESCE(array_agg((r->>'id')::uuid), '{}') INTO page_ids FROM jsonb_array_elements(page) AS r;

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
    -- The page's stored Drive PDFs, readable to the caller: a library paper's own under its id, a
    -- vault copy's under the copy's id (the browser asked for these in a second request, 2.12.0).
    'pdf_assets', COALESCE(
      (SELECT jsonb_agg(jsonb_build_object(
         'publication_id', a.publication_id, 'vault_publication_id', a.vault_publication_id,
         'stored_pdf_url', a.stored_pdf_url) ORDER BY a.id)
       FROM public.publication_pdf_assets AS a
       WHERE a.storage_provider = 'google_drive' AND a.status = 'stored'
         AND (a.vault_publication_id = ANY (page_ids)
              OR (a.vault_publication_id IS NULL AND a.publication_id = ANY (page_ids)))), '[]'::jsonb),
    'total', (result->>'total')::integer,
    'next_cursor', CASE WHEN has_more THEN jsonb_build_object('k', last_row->>'k', 'id', last_row->>'id') END
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.library_paper_ids(p_query text DEFAULT NULL::text, p_filters jsonb DEFAULT '[]'::jsonb)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT COALESCE(array_agg(e.entry_id), '{}')
  FROM public.library_entries(btrim(COALESCE(p_query, '')) <> '' OR jsonb_array_length(COALESCE(p_filters, '[]'::jsonb)) > 0) AS e
  WHERE public.paper_search_matches(e.paper, p_query)
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_filters, '[]'::jsonb)) AS rule
                    WHERE NOT public.paper_filter_matches(e.paper, e.tag_ids, e.vault_ids, rule));
$function$;

CREATE OR REPLACE FUNCTION public.library_tag_counts(p_filters jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT COALESCE(jsonb_object_agg(t.tag_id, t.n), '{}'::jsonb) FROM (
    SELECT tag_id, count(*) AS n
    FROM public.library_entries(jsonb_array_length(COALESCE(p_filters, '[]'::jsonb)) > 0) AS e, unnest(e.tag_ids) AS tag_id
    WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_filters, '[]'::jsonb)) AS rule
                      WHERE NOT public.paper_filter_matches(e.paper, e.tag_ids, e.vault_ids, rule))
    GROUP BY tag_id) AS t;
$function$;
