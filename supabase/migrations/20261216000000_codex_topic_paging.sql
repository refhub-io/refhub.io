-- A Codex topic's papers a page at a time (#295, step 6). get_codex_topic() returned a topic's
-- whole slice of the public corpus (about 4 MB for the largest topics: 850 papers, 3,700
-- relations, 11,000 tag links) and the browser worked out the matches (src/lib/codexDiscovery.ts
-- matchPublicationsForTopic): a paper matches directly when a tag or keyword equals the topic or
-- its notes mention it; a public paper related to a direct match, and not one itself, matches
-- through it. These do that here, and page the two lists.
--
-- SECURITY INVOKER, callable signed out: row-level security decides what's readable, as for
-- get_codex_topic().

-- normalizeTopic: lowercase, hyphens as spaces, whitespace collapsed and trimmed.
CREATE OR REPLACE FUNCTION public.normalize_topic(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(regexp_replace(replace(lower(COALESCE(value, '')), '-', ' '), '\s+', ' ', 'g'));
$$;

-- Every match of a topic: the paper's row (with reading_state and important as the page shows
-- them: unread, not important), its vault, its tag ids, its signals, whether it matches directly,
-- and for a direct match how many related papers match through it.
-- Signals are in matchPublicationsForTopic's order: tags (by link), keywords, notes; or, for a
-- related paper, one citation per direct match it's related to, by relation.
CREATE OR REPLACE FUNCTION public.codex_topic_matches(p_topic text)
RETURNS TABLE (id uuid, paper jsonb, vault_id uuid, tag_ids uuid[], signals jsonb, direct boolean, citations integer)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  topic text := public.normalize_topic(p_topic);
  vault_ids uuid[];
  public_ids uuid[];
  topic_tag_ids uuid[];
  candidate_ids uuid[];
  paper_ids uuid[];
BEGIN
  IF topic = '' THEN RETURN; END IF;

  -- As get_codex_topic(): the papers mentioning the topic, and the public papers related to them.
  vault_ids := ARRAY(SELECT v.id FROM public.vaults AS v WHERE v.visibility = 'public');
  public_ids := ARRAY(SELECT vp.id FROM public.vault_publications AS vp WHERE vp.vault_id = ANY (vault_ids));
  topic_tag_ids := ARRAY(SELECT t.id FROM public.tags AS t WHERE public.normalize_topic(t.name) = topic);
  candidate_ids := ARRAY(
    SELECT m.id FROM public.codex_public_papers_mentioning(topic) AS m(id)
    UNION
    SELECT pt.vault_publication_id FROM public.tag_links_for_papers(public_ids, '{}') AS pt
    WHERE pt.tag_id = ANY (topic_tag_ids));
  paper_ids := ARRAY(
    SELECT unnest(candidate_ids)
    UNION
    SELECT vp.id
    FROM public.relations_for_papers(candidate_ids) AS r
    JOIN public.vault_publications AS vp
      ON vp.id = CASE WHEN r.publication_id = ANY (candidate_ids) THEN r.related_publication_id ELSE r.publication_id END
    WHERE vp.vault_id = ANY (vault_ids));

  RETURN QUERY
  WITH papers AS MATERIALIZED (
    SELECT vp.id, vp.vault_id, vp.keywords, vp.notes,
           to_jsonb(vp) || jsonb_build_object('reading_state', 'unread', 'important', false) AS paper
    FROM public.vault_publications AS vp
    WHERE vp.id = ANY (paper_ids)
  ),
  links AS MATERIALIZED (
    SELECT pt.id AS link_id, pt.vault_publication_id AS paper_id, pt.tag_id, t.name
    FROM public.tag_links_for_papers(paper_ids, '{}') AS pt
    JOIN public.tags AS t ON t.id = pt.tag_id
  ),
  -- Grouped once per paper, not looked up per paper: a topic has hundreds of papers and
  -- thousands of tag links and relations.
  tag_ids AS (
    SELECT l.paper_id, array_agg(l.tag_id ORDER BY l.link_id) AS ids FROM links AS l GROUP BY l.paper_id
  ),
  tag_signals AS (
    SELECT l.paper_id, jsonb_agg(jsonb_build_object('type', 'tag', 'value', l.name) ORDER BY l.link_id) AS signals
    FROM links AS l WHERE public.normalize_topic(l.name) = topic GROUP BY l.paper_id
  ),
  keyword_signals AS (
    SELECT p.id AS paper_id, jsonb_agg(jsonb_build_object('type', 'keyword', 'value', k.word) ORDER BY k.n) AS signals
    FROM papers AS p, unnest(p.keywords) WITH ORDINALITY AS k(word, n)
    WHERE public.normalize_topic(k.word) = topic GROUP BY p.id
  ),
  direct_signals AS MATERIALIZED (
    SELECT p.id,
           COALESCE(ts.signals, '[]'::jsonb) || COALESCE(ks.signals, '[]'::jsonb)
           -- The page shows "mentioned in notes", not the notes: no snippet.
           || CASE WHEN COALESCE(p.notes, '') <> '' AND strpos(lower(p.notes), topic) > 0
                   THEN jsonb_build_array(jsonb_build_object('type', 'notes', 'snippet', '')) ELSE '[]'::jsonb END AS signals
    FROM papers AS p
    LEFT JOIN tag_signals AS ts ON ts.paper_id = p.id
    LEFT JOIN keyword_signals AS ks ON ks.paper_id = p.id
  ),
  directs AS MATERIALIZED (
    SELECT d.id FROM direct_signals AS d WHERE jsonb_array_length(d.signals) > 0
  ),
  relations AS MATERIALIZED (
    SELECT r.id, r.publication_id, r.related_publication_id
    FROM public.relations_for_papers(candidate_ids) AS r
    WHERE r.publication_id = ANY (paper_ids) AND r.related_publication_id = ANY (paper_ids)
  ),
  -- A related paper's citations: each direct match it's related to, once, by first relation.
  edges AS MATERIALIZED (
    SELECT e.via, e.other, min(e.relation_id::text) AS first_relation
    FROM (
      SELECT r.id AS relation_id, r.publication_id AS via, r.related_publication_id AS other FROM relations AS r
      UNION ALL
      SELECT r.id, r.related_publication_id, r.publication_id FROM relations AS r
    ) AS e
    JOIN directs AS d ON d.id = e.via
    LEFT JOIN directs AS o ON o.id = e.other
    WHERE o.id IS NULL
    GROUP BY e.via, e.other
  ),
  citation_signals AS (
    SELECT e.other AS paper_id,
           jsonb_agg(jsonb_build_object('type', 'citation', 'viaPublicationId', e.via) ORDER BY e.first_relation, e.via) AS signals
    FROM edges AS e GROUP BY e.other
  ),
  citation_counts AS (
    SELECT e.via AS paper_id, count(*)::integer AS n FROM edges AS e GROUP BY e.via
  )
  SELECT p.id, p.paper, p.vault_id,
         COALESCE(ti.ids, '{}'),
         CASE WHEN d.id IS NOT NULL THEN ds.signals ELSE cs.signals END,
         d.id IS NOT NULL,
         CASE WHEN d.id IS NOT NULL THEN COALESCE(cc.n, 0) ELSE 0 END
  FROM papers AS p
  JOIN direct_signals AS ds ON ds.id = p.id
  LEFT JOIN directs AS d ON d.id = p.id
  LEFT JOIN tag_ids AS ti ON ti.paper_id = p.id
  LEFT JOIN citation_signals AS cs ON cs.paper_id = p.id
  LEFT JOIN citation_counts AS cc ON cc.paper_id = p.id
  WHERE d.id IS NOT NULL OR cs.paper_id IS NOT NULL;
END;
$$;

-- One page of a topic's direct matches (p_direct) or of the papers related to them:
-- { papers, signals, vaults, citations, total, next_cursor }. signals, vaults and citations map
-- each paper id on the page to its signals, its vault id and (direct matches) the related papers
-- matching through it. Search, filters and sorts as list_vault_papers(); the paper's id breaks ties.
-- (The topic's own sorts order the "why these matched" list, in the browser, over what's loaded.)
CREATE OR REPLACE FUNCTION public.list_codex_topic_papers(
  p_topic text,
  p_direct boolean DEFAULT true,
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
        AND public.paper_search_matches(t.paper, $4)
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
$$;

-- What a topic's page shows besides its lists: { direct_total, related_total, new_in_30_days,
-- related_topics, vaults, popularity, curators }.
-- - related_topics: the other topics its direct matches carry (their keywords and tag names,
--   normalized), most shared first, then by name (deriveRelatedTopics).
-- - vaults: every matched paper's vault; popularity: their favorites and forks.
-- - curators: the owners of the vaults with a direct match, where their profile is readable.
CREATE OR REPLACE FUNCTION public.get_codex_topic_summary(p_topic text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH m AS MATERIALIZED (SELECT * FROM public.codex_topic_matches(p_topic)),
  matched_vaults AS MATERIALIZED (
    SELECT v.* FROM public.vaults AS v WHERE v.id IN (SELECT m.vault_id FROM m)
  ),
  co_topics AS (
    SELECT c.name, count(*) AS n
    FROM m,
    LATERAL (
      SELECT public.normalize_topic(k) AS name
      FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(m.paper->'keywords') = 'array' THEN m.paper->'keywords' ELSE '[]'::jsonb END) AS k
      UNION
      SELECT public.normalize_topic(t.name) FROM public.tags AS t WHERE t.id = ANY (m.tag_ids)
      UNION
      SELECT public.normalize_topic(s->>'value') FROM jsonb_array_elements(m.signals) AS s WHERE s->>'type' IN ('tag', 'keyword')
    ) AS c
    WHERE m.direct AND c.name IS NOT NULL AND c.name <> public.normalize_topic(p_topic)
    GROUP BY c.name
  )
  SELECT jsonb_build_object(
    'direct_total', (SELECT count(*) FROM m WHERE m.direct),
    'related_total', (SELECT count(*) FROM m WHERE NOT m.direct),
    'new_in_30_days', (SELECT count(*) FROM m WHERE m.direct AND (m.paper->>'created_at')::timestamptz >= now() - interval '30 days'),
    'related_topics', COALESCE((SELECT jsonb_agg(c.name ORDER BY c.n DESC, c.name COLLATE "und-x-icu") FROM co_topics AS c), '[]'::jsonb),
    'vaults', COALESCE((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.id) FROM matched_vaults AS v), '[]'::jsonb),
    'popularity', COALESCE((SELECT jsonb_object_agg(v.id, jsonb_build_object(
        'favorites', (SELECT count(*) FROM public.vault_favorites AS f WHERE f.vault_id = v.id),
        'forks', (SELECT count(*) FROM public.vault_forks AS f WHERE f.original_vault_id = v.id))) FROM matched_vaults AS v), '{}'::jsonb),
    'curators', COALESCE((SELECT jsonb_object_agg(p.user_id, jsonb_build_object('display_name', p.display_name, 'username', p.username))
        FROM public.profiles AS p
        WHERE p.user_id IN (SELECT v.user_id FROM matched_vaults AS v WHERE v.id IN (SELECT m.vault_id FROM m WHERE m.direct))), '{}'::jsonb));
$$;

GRANT EXECUTE ON FUNCTION public.normalize_topic(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.codex_topic_matches(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_codex_topic_papers(text, boolean, text, jsonb, text, text, jsonb, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_codex_topic_summary(text) TO anon, authenticated;
