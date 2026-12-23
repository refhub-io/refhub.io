-- Search by words, not one phrase. A query used to match only as typed, as one phrase, so "trust
-- uncertainty" found nothing unless those words sat side by side, and a question in plain words
-- (bibbi's searches) found nothing at all.
--
-- search_words(query) splits a query into lowercase words, without filler words ("and", "in",
-- "the"…); a query of filler words only is taken as written. paper_search_matches(paper, query),
-- behind the vault, library and codex searches, now matches a paper with every word somewhere in its
-- title, abstract, authors, venue (journal or booktitle) or keywords. A part of a word still
-- matches, so the search box works as you type ("flash" finds FlashAttention).
--
-- search_vault_paper_ids(vault, query) is bibbi's search (through the API's search route): the
-- papers in a vault the caller may read (readable_vault_publications) with every word, or, when
-- none has them all, those with the most words, best first.

CREATE OR REPLACE FUNCTION public.search_words(query text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN cardinality(words) = 0 THEN ARRAY[lower(btrim(COALESCE(query, '')))] ELSE words END
  FROM (
    SELECT ARRAY(
      SELECT DISTINCT word
      FROM regexp_split_to_table(lower(COALESCE(query, '')), '[^[:alnum:]]+') AS word
      WHERE word <> '' AND word <> ALL (ARRAY[
        'a', 'an', 'and', 'or', 'the', 'of', 'in', 'on', 'for', 'to', 'with', 'by', 'at', 'from', 'as',
        'is', 'are', 'was', 'be', 'it', 'its', 'this', 'that', 'these', 'those', 'about', 'into', 'over',
        'which', 'what', 'how', 'why', 'who', 'do', 'does', 'paper', 'papers'])
      LIMIT 12
    ) AS words
  ) AS split;
$$;

-- The words as LIKE patterns (%word%). Words are letters and digits only, so nothing needs escaping.
CREATE OR REPLACE FUNCTION public.search_patterns(query text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT ARRAY(SELECT '%' || w || '%' FROM unnest(public.search_words(query)) AS w);
$$;

-- paper_matches_patterns runs once per paper on every vault, library and codex search, so Postgres has
-- to inline it: one expression of immutable parts (|| rather than concat_ws, which is only stable),
-- no subquery and no search_path of its own (each of these stops inlining),
-- so the query's patterns are worked out once, not per paper. Calling helpers per paper made a
-- 20,000-paper search over five times slower. It only calls built-ins and schema-qualified functions,
-- and runs with the caller's rights. Authors and keywords are read as their JSON text: a substring
-- search finds a name in it just the same.
CREATE OR REPLACE FUNCTION public.paper_matches_patterns(paper jsonb, patterns text[])
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT patterns IS NULL OR cardinality(patterns) = 0
    OR lower(COALESCE(paper->>'title', '') || ' ' || COALESCE(paper->>'abstract', '') || ' ' || COALESCE(paper->>'journal', '') || ' '
             || COALESCE(paper->>'booktitle', '') || ' ' || COALESCE(paper->>'authors', '') || ' ' || COALESCE(paper->>'keywords', ''))
       LIKE ALL (patterns);
$$;

-- The same for a query as typed. The searches below pass the patterns as (SELECT search_patterns(q)),
-- which Postgres works out once per search rather than once per paper.
CREATE OR REPLACE FUNCTION public.paper_search_matches(paper jsonb, query text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT query IS NULL OR btrim(query) = '' OR public.paper_matches_patterns(paper, public.search_patterns(query));
$$;

-- The vault, library and codex searches, unchanged but for how they match: patterns worked out once.
CREATE OR REPLACE FUNCTION public.vault_paper_matches(p_vault_id uuid, p_query text DEFAULT NULL::text, p_filters jsonb DEFAULT '[]'::jsonb)
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  rules jsonb := COALESCE(p_filters, '[]'::jsonb);
  vp_ids uuid[];
  needs_vaults boolean;
BEGIN
  SELECT COALESCE(array_agg(vp.id), '{}') INTO vp_ids FROM public.readable_vault_publications AS vp WHERE vp.vault_id = p_vault_id;
  needs_vaults := EXISTS (SELECT 1 FROM jsonb_array_elements(rules) AS r WHERE r->>'field' = 'vault');
  RETURN QUERY
  WITH tags AS (
    SELECT pt.vault_publication_id AS id, array_agg(pt.tag_id) AS tag_ids
    FROM public.tag_links_for_papers(vp_ids, '{}') AS pt
    WHERE jsonb_array_length(rules) > 0
    GROUP BY pt.vault_publication_id
  )
  SELECT vp.id
  FROM public.readable_vault_publications AS vp
  LEFT JOIN tags ON tags.id = vp.id
  WHERE vp.vault_id = p_vault_id
    AND public.paper_matches_patterns(to_jsonb(vp), (SELECT public.search_patterns(p_query)))
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(rules) AS rule
      WHERE NOT public.paper_filter_matches(
        to_jsonb(vp),
        tags.tag_ids,
        CASE WHEN needs_vaults THEN ARRAY(
          SELECT DISTINCT o.vault_id FROM public.readable_vault_publications AS o
          WHERE o.id = vp.id OR (vp.original_publication_id IS NOT NULL AND o.original_publication_id = vp.original_publication_id))
        END,
        rule));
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
  WHERE public.paper_matches_patterns(e.paper, (SELECT public.search_patterns(p_query)))
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_filters, '[]'::jsonb)) AS rule
                    WHERE NOT public.paper_filter_matches(e.paper, e.tag_ids, e.vault_ids, rule));
$function$;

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
      WHERE public.paper_matches_patterns(e.paper, (SELECT public.search_patterns($3)))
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

CREATE OR REPLACE FUNCTION public.list_codex_topic_papers(p_topic text, p_direct boolean DEFAULT true, p_query text DEFAULT NULL::text, p_filters jsonb DEFAULT '[]'::jsonb, p_sort text DEFAULT 'created'::text, p_direction text DEFAULT 'desc'::text, p_after jsonb DEFAULT NULL::jsonb, p_limit integer DEFAULT 100)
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
BEGIN
  key_expr := CASE p_sort
    WHEN 'title' THEN 'COALESCE(m.paper->>''title'', '''') COLLATE "und-x-icu"'
    WHEN 'authors' THEN 'COALESCE(m.paper->''authors''->>0, '''') COLLATE "und-x-icu"'
    WHEN 'year' THEN 'COALESCE((m.paper->>''year'')::integer, 0)'
    WHEN 'journal' THEN 'COALESCE(m.paper->>''journal'', '''') COLLATE "und-x-icu"'
    WHEN 'type' THEN 'COALESCE(m.paper->>''publication_type'', '''') COLLATE "und-x-icu"'
    WHEN 'reading_state' THEN '0'
    WHEN 'important' THEN '0'
    ELSE '(m.paper->>''created_at'')::timestamptz'
  END;
  key_type := CASE
    WHEN p_sort IN ('title', 'authors', 'journal', 'type') THEN 'text COLLATE "und-x-icu"'
    WHEN p_sort IN ('year', 'reading_state', 'important') THEN 'integer'
    ELSE 'timestamptz'
  END;

  EXECUTE format($q$
    WITH m AS MATERIALIZED (
      SELECT t.* FROM public.codex_topic_matches($3) AS t
      WHERE t.direct = $6
        AND public.paper_matches_patterns(t.paper, (SELECT public.search_patterns($4)))
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE($5, '[]'::jsonb)) AS rule
                        WHERE NOT public.paper_filter_matches(t.paper, t.tag_ids, ARRAY[t.vault_id], rule))
    ),
    rows AS (
      SELECT jsonb_build_object('paper', m.paper, 'id', m.id, 'vault', m.vault_id, 'signals', m.signals,
                                'citations', m.citations, 'k', (%1$s)::text) AS row,
             row_number() OVER (ORDER BY %1$s %2$s, m.id %2$s) AS ord
      FROM m
      WHERE ($1::jsonb IS NULL OR ((%1$s), m.id) %3$s ((($1->>'k')::%4$s), ($1->>'id')::uuid))
      ORDER BY %1$s %2$s, m.id %2$s
      LIMIT $2
    )
    SELECT jsonb_build_object('page', COALESCE((SELECT jsonb_agg(row ORDER BY ord) FROM rows), '[]'::jsonb), 'total', (SELECT count(*) FROM m))
  $q$, key_expr, dir, cmp, key_type)
  INTO result
  USING p_after, page_size + 1, p_topic, p_query, p_filters, COALESCE(p_direct, true);

  page := result->'page';
  has_more := jsonb_array_length(page) > page_size;
  IF has_more THEN page := page - page_size; END IF;
  last_row := page->(jsonb_array_length(page) - 1);

  RETURN jsonb_build_object(
    'papers', COALESCE((SELECT jsonb_agg(r->'paper') FROM jsonb_array_elements(page) AS r), '[]'::jsonb),
    'signals', COALESCE((SELECT jsonb_object_agg(r->>'id', r->'signals') FROM jsonb_array_elements(page) AS r), '{}'::jsonb),
    'vaults', COALESCE((SELECT jsonb_object_agg(r->>'id', r->'vault') FROM jsonb_array_elements(page) AS r), '{}'::jsonb),
    'citations', COALESCE((SELECT jsonb_object_agg(r->>'id', r->'citations') FROM jsonb_array_elements(page) AS r), '{}'::jsonb),
    'total', (result->>'total')::integer,
    'next_cursor', CASE WHEN has_more THEN jsonb_build_object('k', last_row->>'k', 'id', last_row->>'id') END
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.search_vault_paper_ids(p_vault_id uuid, p_query text)
RETURNS TABLE (id uuid, matched integer)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH words AS (SELECT unnest(public.search_words(p_query)) AS w),
  scored AS (
    SELECT vp.id, vp.title,
           (SELECT count(*) FROM words WHERE strpos(lower(concat_ws(' ', vp.title, vp.abstract, vp.journal, vp.booktitle, array_to_string(vp.authors, ' '), array_to_string(vp.keywords, ' '))), words.w) > 0)::integer AS matched
    FROM public.readable_vault_publications AS vp
    WHERE vp.vault_id = p_vault_id AND btrim(COALESCE(p_query, '')) <> ''
  ),
  every AS (SELECT count(*)::integer AS n FROM words)
  SELECT s.id, s.matched
  FROM scored AS s, every
  WHERE s.matched > 0
    AND (s.matched = every.n OR NOT EXISTS (SELECT 1 FROM scored AS all_words WHERE all_words.matched = every.n))
  ORDER BY s.matched DESC, s.title, s.id;
$$;

REVOKE ALL ON FUNCTION public.search_vault_paper_ids(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_vault_paper_ids(uuid, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.search_words(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.search_patterns(text) TO anon, authenticated, service_role;
