-- Paging a vault's papers on the server (#295, step 2a). get_vault_content() returns a whole vault:
-- every paper, tag link and relation, and the browser searches, filters and sorts. These functions
-- return one page of papers with that page's tag links, relation counts and stored PDFs, plus the
-- total; search, filters and sorting run here, over the whole vault, with the browser's rules
-- (src/components/publications/FilterBuilder.tsx applyFilters, src/lib/publicationSort.ts).
--
-- All are SECURITY INVOKER: a caller sees what row-level security lets them see of the vault, as
-- with get_vault_content(). Anonymous visitors can call them, for public vault pages.
--
-- Nothing calls them yet; the vault page moves to them in the next step, and get_vault_content()
-- goes once nothing uses it.

-- The default order ("recently added") pages through this index.
CREATE INDEX IF NOT EXISTS idx_vault_publications_vault_created
  ON public.vault_publications (vault_id, created_at DESC, id DESC);

-- Whether a paper passes one filter rule ({ field, operator, value }), with applyFilters' rules:
-- text compares case-insensitively, tags and vault are lists of ids, year is a number (missing
-- counts as 0 for greater/less than, as in JavaScript), and "empty" means missing or blank.
-- `paper` is the paper's row as jsonb, so the library's papers can use this later.
CREATE OR REPLACE FUNCTION public.paper_filter_matches(paper jsonb, tag_ids uuid[], vault_ids uuid[], rule jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  field text := rule->>'field';
  op text := rule->>'operator';
  val text := COALESCE(rule->>'value', '');
  list uuid[];
  txt text;
  yr integer;
  num integer := NULLIF(substring(val FROM '^\s*(-?\d+)'), '')::integer; -- parseInt
BEGIN
  IF field IN ('tags', 'vault') THEN
    list := CASE WHEN field = 'tags' THEN COALESCE(tag_ids, '{}') ELSE COALESCE(vault_ids, '{}') END;
    RETURN COALESCE(CASE op
      WHEN 'contains' THEN val = ANY (list::text[])
      WHEN 'equals' THEN val = ANY (list::text[])
      WHEN 'not_contains' THEN NOT (val = ANY (list::text[]))
      WHEN 'not_equals' THEN NOT (val = ANY (list::text[]))
      WHEN 'is_empty' THEN cardinality(list) = 0
      WHEN 'is_not_empty' THEN cardinality(list) > 0
      ELSE false
    END, false); -- never NULL: a missing value fails the rule
  END IF;

  IF field = 'year' THEN
    yr := (paper->>'year')::integer;
    RETURN COALESCE(CASE op
      WHEN 'equals' THEN num IS NOT NULL AND yr = num
      WHEN 'not_equals' THEN num IS NULL OR yr IS DISTINCT FROM num
      WHEN 'greater_than' THEN num IS NOT NULL AND COALESCE(yr, 0) > num
      WHEN 'less_than' THEN num IS NOT NULL AND COALESCE(yr, 0) < num
      WHEN 'is_empty' THEN yr IS NULL OR yr = 0
      WHEN 'is_not_empty' THEN yr IS NOT NULL AND yr <> 0
      WHEN 'contains' THEN strpos(COALESCE(yr::text, ''), val) > 0
      WHEN 'not_contains' THEN strpos(COALESCE(yr::text, ''), val) = 0
      ELSE false
    END, false); -- never NULL: a missing value fails the rule
  END IF;

  txt := CASE field
    WHEN 'title' THEN COALESCE(paper->>'title', '')
    WHEN 'authors' THEN COALESCE((SELECT string_agg(a, ' ') FROM jsonb_array_elements_text(COALESCE(paper->'authors', '[]'::jsonb)) AS a), '')
    WHEN 'journal' THEN COALESCE(paper->>'journal', '')
    WHEN 'doi' THEN COALESCE(paper->>'doi', '')
    WHEN 'notes' THEN COALESCE(paper->>'notes', '')
    WHEN 'publication_type' THEN COALESCE(paper->>'publication_type', '')
    WHEN 'reading_state' THEN COALESCE(paper->>'reading_state', '')
    WHEN 'important' THEN CASE WHEN COALESCE((paper->>'important')::boolean, false) THEN 'true' ELSE 'false' END
    ELSE ''
  END;
  RETURN COALESCE(CASE op
    WHEN 'contains' THEN strpos(lower(txt), lower(val)) > 0
    WHEN 'not_contains' THEN strpos(lower(txt), lower(val)) = 0
    WHEN 'equals' THEN lower(txt) = lower(val)
    WHEN 'not_equals' THEN lower(txt) <> lower(val)
    WHEN 'is_empty' THEN btrim(txt) = ''
    WHEN 'is_not_empty' THEN btrim(txt) <> ''
    ELSE false -- greater/less than: only for year
  END, false); -- never NULL: a missing value fails the rule
END;
$$;

-- Whether a paper matches the search box: title, any author or the venue contains the query,
-- case-insensitively (PublicationList's search).
CREATE OR REPLACE FUNCTION public.paper_search_matches(paper jsonb, query text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT query IS NULL OR btrim(query) = ''
    OR strpos(lower(COALESCE(paper->>'title', '')), lower(query)) > 0
    OR strpos(lower(COALESCE(paper->>'journal', '')), lower(query)) > 0
    OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(paper->'authors', '[]'::jsonb)) AS a
               WHERE strpos(lower(a), lower(query)) > 0);
$$;

-- The ids of a vault's papers matching the search and every filter rule, for paging, the total and
-- "select all". Tags are the vault copy's own links; vaults are every vault the caller can see that
-- holds the paper (this copy, or another copy of the same library paper).
CREATE OR REPLACE FUNCTION public.vault_paper_matches(p_vault_id uuid, p_query text DEFAULT NULL, p_filters jsonb DEFAULT '[]'::jsonb)
RETURNS SETOF uuid
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  rules jsonb := COALESCE(p_filters, '[]'::jsonb);
  vp_ids uuid[];
  needs_vaults boolean;
BEGIN
  SELECT COALESCE(array_agg(vp.id), '{}') INTO vp_ids FROM public.vault_publications AS vp WHERE vp.vault_id = p_vault_id;
  needs_vaults := EXISTS (SELECT 1 FROM jsonb_array_elements(rules) AS r WHERE r->>'field' = 'vault');
  RETURN QUERY
  WITH tags AS (
    SELECT pt.vault_publication_id AS id, array_agg(pt.tag_id) AS tag_ids
    FROM public.tag_links_for_papers(vp_ids, '{}') AS pt
    WHERE jsonb_array_length(rules) > 0
    GROUP BY pt.vault_publication_id
  )
  SELECT vp.id
  FROM public.vault_publications AS vp
  LEFT JOIN tags ON tags.id = vp.id
  WHERE vp.vault_id = p_vault_id
    AND public.paper_search_matches(to_jsonb(vp), p_query)
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(rules) AS rule
      WHERE NOT public.paper_filter_matches(
        to_jsonb(vp),
        tags.tag_ids,
        CASE WHEN needs_vaults THEN ARRAY(
          SELECT DISTINCT o.vault_id FROM public.vault_publications AS o
          WHERE o.id = vp.id OR (vp.original_publication_id IS NOT NULL AND o.original_publication_id = vp.original_publication_id))
        END,
        rule));
END;
$$;

-- One page of a vault's papers: { papers, tag_links, relation_counts, pdf_assets, total, next_cursor }.
--
-- p_sort is one of created, title, authors, year, journal, type, reading_state, important, and
-- p_direction asc or desc, as SortField and SortDirection; the paper's id breaks ties. Missing values
-- sort as the browser sorts them: empty text, year 0. Text compares with ICU's root collation, as
-- localeCompare does. Pages follow a cursor ({ k, id } of the last row; next_cursor is null at the
-- end), so papers added meanwhile don't shift them.
CREATE OR REPLACE FUNCTION public.list_vault_papers(
  p_vault_id uuid,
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
  matched uuid[];
  page jsonb;
  page_ids uuid[];
  original_ids uuid[];
  last_row jsonb;
  has_more boolean;
BEGIN
  key_expr := CASE p_sort
    WHEN 'title' THEN 'COALESCE(vp.title, '''') COLLATE "und-x-icu"'
    WHEN 'authors' THEN 'COALESCE(vp.authors[1], '''') COLLATE "und-x-icu"'
    WHEN 'year' THEN 'COALESCE(vp.year, 0)'
    WHEN 'journal' THEN 'COALESCE(vp.journal, '''') COLLATE "und-x-icu"'
    WHEN 'type' THEN 'COALESCE(vp.publication_type, '''') COLLATE "und-x-icu"'
    WHEN 'reading_state' THEN 'CASE vp.reading_state WHEN ''unread'' THEN 0 WHEN ''skimmed'' THEN 1 WHEN ''read'' THEN 2 ELSE 0 END'
    WHEN 'important' THEN 'COALESCE(vp.important, false)::integer'
    ELSE 'vp.created_at'
  END;
  key_type := CASE
    WHEN p_sort IN ('title', 'authors', 'journal', 'type') THEN 'text COLLATE "und-x-icu"'
    WHEN p_sort IN ('year', 'reading_state', 'important') THEN 'integer'
    ELSE 'timestamptz'
  END;

  SELECT COALESCE(array_agg(m), '{}') INTO matched FROM public.vault_paper_matches(p_vault_id, p_query, p_filters) AS m;

  -- One row more than a page, to know whether there's a next one.
  EXECUTE format($q$
    SELECT COALESCE(jsonb_agg(row ORDER BY ord), '[]'::jsonb)
    FROM (
      SELECT jsonb_build_object('paper', to_jsonb(vp), 'k', (%1$s)::text) AS row,
             row_number() OVER (ORDER BY %1$s %2$s, vp.id %2$s) AS ord
      FROM public.vault_publications AS vp
      WHERE vp.id = ANY ($1)
        AND ($2::jsonb IS NULL OR ((%1$s), vp.id) %3$s ((($2->>'k')::%4$s), ($2->>'id')::uuid))
      ORDER BY %1$s %2$s, vp.id %2$s
      LIMIT $3
    ) AS rows
  $q$, key_expr, dir, cmp, key_type)
  INTO page
  USING matched, p_after, page_size + 1;

  has_more := jsonb_array_length(page) > page_size;
  IF has_more THEN page := page - page_size; END IF;
  last_row := page->(jsonb_array_length(page) - 1);

  SELECT COALESCE(array_agg((r->'paper'->>'id')::uuid), '{}'),
         COALESCE(array_agg(DISTINCT (r->'paper'->>'original_publication_id')::uuid)
                  FILTER (WHERE r->'paper'->>'original_publication_id' IS NOT NULL), '{}')
    INTO page_ids, original_ids
    FROM jsonb_array_elements(page) AS r;

  RETURN jsonb_build_object(
    'papers', COALESCE((SELECT jsonb_agg(r->'paper') FROM jsonb_array_elements(page) AS r), '[]'::jsonb),
    'tag_links', COALESCE(
      (SELECT jsonb_agg(to_jsonb(pt) ORDER BY pt.id)
       FROM public.tag_links_for_papers(page_ids, original_ids) AS pt), '[]'::jsonb),
    'relation_counts', COALESCE(
      (SELECT jsonb_object_agg(c.id, c.n) FROM (
         SELECT p.id, count(*) AS n
         FROM public.relations_for_papers(page_ids) AS r
         JOIN unnest(page_ids) AS p(id) ON p.id IN (r.publication_id, r.related_publication_id)
         GROUP BY p.id) AS c), '{}'::jsonb),
    'pdf_assets', COALESCE(
      (SELECT jsonb_agg(jsonb_build_object(
         'publication_id', a.publication_id, 'vault_publication_id', a.vault_publication_id,
         'stored_pdf_url', a.stored_pdf_url) ORDER BY a.id)
       FROM public.publication_pdf_assets AS a
       WHERE a.storage_provider = 'google_drive' AND a.status = 'stored'
         AND (a.vault_publication_id = ANY (page_ids)
              OR (a.vault_publication_id IS NULL AND a.publication_id = ANY (original_ids)))), '[]'::jsonb),
    'total', cardinality(matched),
    'next_cursor', CASE WHEN has_more THEN jsonb_build_object('k', last_row->>'k', 'id', last_row->'paper'->>'id') END
  );
END;
$$;

-- Every matching paper's id: "select all", export and bulk actions.
CREATE OR REPLACE FUNCTION public.vault_paper_ids(p_vault_id uuid, p_query text DEFAULT NULL, p_filters jsonb DEFAULT '[]'::jsonb)
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT COALESCE(array_agg(m), '{}') FROM public.vault_paper_matches(p_vault_id, p_query, p_filters) AS m;
$$;

-- How many of the vault's papers carry each tag ({ tag_id: count }), over the whole vault: the tag
-- sidebar's counts.
CREATE OR REPLACE FUNCTION public.vault_tag_counts(p_vault_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT COALESCE(jsonb_object_agg(c.tag_id, c.n), '{}'::jsonb) FROM (
    SELECT pt.tag_id, count(DISTINCT pt.vault_publication_id) AS n
    FROM public.tag_links_for_papers(
      ARRAY(SELECT vp.id FROM public.vault_publications AS vp WHERE vp.vault_id = p_vault_id), '{}') AS pt
    GROUP BY pt.tag_id) AS c;
$$;

-- The rest of a vault page, without its papers: the vault, its tags and the caller's personal tags,
-- and its shares, as get_vault_content() returns them.
CREATE OR REPLACE FUNCTION public.get_vault_meta(p_vault_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'vault', (SELECT to_jsonb(v) FROM public.vaults AS v WHERE v.id = p_vault_id),
    'tags', COALESCE(
      (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.vault_id IS NULL, t.name, t.id)
       FROM public.tags AS t
       WHERE t.vault_id = p_vault_id OR (t.user_id = (SELECT auth.uid()) AND t.vault_id IS NULL)), '[]'::jsonb),
    'vault_shares', COALESCE(
      (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.created_at, s.id)
       FROM public.vault_shares AS s WHERE s.vault_id = p_vault_id), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.paper_filter_matches(jsonb, uuid[], uuid[], jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.paper_search_matches(jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vault_paper_matches(uuid, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.list_vault_papers(uuid, text, jsonb, text, text, jsonb, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vault_paper_ids(uuid, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vault_tag_counts(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_vault_meta(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.paper_filter_matches(jsonb, uuid[], uuid[], jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.paper_search_matches(jsonb, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vault_paper_matches(uuid, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_vault_papers(uuid, text, jsonb, text, text, jsonb, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vault_paper_ids(uuid, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vault_tag_counts(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_vault_meta(uuid) TO anon, authenticated;
