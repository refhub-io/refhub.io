-- A paper's notes, reading state and star are for its vault's members only (#463, part 1 of 2).
--
-- People outside a public vault (signed out, signed in, or through an API key) could read them:
-- the public page hides them, but the table, list_vault_papers() and the API returned them.
-- readable_vault_publications is the table as anyone may read it: the vaults you belong to (owner
-- or share), plus public vaults, with notes, reading_state and important blanked (null, 'unread',
-- false) unless you belong to the vault. featured_note is meant for visitors and stays.
--
-- This migration only adds the view and points readers at it, so it can be applied any time. The
-- functions that serve public vaults read through it, so their answers are blanked from now on.
-- Part 2 (a later migration, after the web app and the API read public vaults through the view)
-- takes outsiders' read access to the table itself away.
--
-- The view runs as its owner, so it decides who sees what itself (its WHERE), and it is a
-- security barrier, so a caller's own functions can't see rows before that WHERE does. It is
-- read-only: a view run as its owner would bypass the table's policies on writes, so callers get
-- SELECT and nothing else. A column added to vault_publications later has to be added here too
-- (test/sql/readable-vault-publications.sql checks the columns match).
--
-- Codex topics stop matching on notes: a topic page listed papers whose notes mentioned it.

CREATE VIEW public.readable_vault_publications WITH (security_barrier = true) AS
SELECT
  vp.id,
  vp.vault_id,
  vp.original_publication_id,
  vp.title,
  vp.authors,
  vp.year,
  vp.journal,
  vp.volume,
  vp.issue,
  vp.pages,
  vp.doi,
  vp.url,
  vp.abstract,
  vp.pdf_url,
  vp.bibtex_key,
  vp.publication_type,
  CASE WHEN m.member THEN vp.notes END AS notes,
  vp.booktitle,
  vp.chapter,
  vp.edition,
  vp.editor,
  vp.howpublished,
  vp.institution,
  vp.number,
  vp.organization,
  vp.publisher,
  vp.school,
  vp.series,
  vp.type,
  vp.eid,
  vp.isbn,
  vp.issn,
  vp.keywords,
  vp.created_at,
  vp.updated_at,
  vp.created_by,
  vp.version,
  vp.updated_by,
  CASE WHEN m.member THEN vp.reading_state ELSE 'unread' END AS reading_state,
  CASE WHEN m.member THEN vp.important ELSE false END AS important,
  vp.section_id,
  vp.section_position,
  vp.featured,
  vp.featured_note,
  vp.detached_at
FROM public.vault_publications AS vp
-- Membership as member_vault_ids() has it (owned or shared), written out: a view checks the
-- functions it calls as the caller, and signed-out visitors may not call that one.
CROSS JOIN LATERAL (SELECT vp.vault_id IN (
  SELECT o.id FROM public.vaults AS o WHERE o.user_id = (SELECT auth.uid())
  UNION ALL
  SELECT s.vault_id FROM public.vault_shares AS s WHERE s.shared_with_user_id = (SELECT auth.uid())) AS member) AS m
WHERE m.member
   OR EXISTS (SELECT 1 FROM public.vaults AS v WHERE v.id = vp.vault_id AND v.visibility = 'public');

REVOKE ALL ON public.readable_vault_publications FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.readable_vault_publications TO anon, authenticated, service_role;

-- Functions that serve public vaults read through the view.
CREATE OR REPLACE FUNCTION public.list_vault_papers(p_vault_id uuid, p_query text DEFAULT NULL::text, p_filters jsonb DEFAULT '[]'::jsonb, p_sort text DEFAULT 'created'::text, p_direction text DEFAULT 'desc'::text, p_after jsonb DEFAULT NULL::jsonb, p_limit integer DEFAULT 100)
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
      FROM public.readable_vault_publications AS vp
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
$function$;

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
    AND public.paper_search_matches(to_jsonb(vp), p_query)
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

CREATE OR REPLACE FUNCTION public.vault_tag_counts(p_vault_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT COALESCE(jsonb_object_agg(c.tag_id, c.n), '{}'::jsonb) FROM (
    SELECT pt.tag_id, count(DISTINCT pt.vault_publication_id) AS n
    FROM public.tag_links_for_papers(
      ARRAY(SELECT vp.id FROM public.readable_vault_publications AS vp WHERE vp.vault_id = p_vault_id), '{}') AS pt
    GROUP BY pt.tag_id) AS c;
$function$;

CREATE OR REPLACE FUNCTION public.get_vault_meta(p_vault_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'vault', (SELECT to_jsonb(v) FROM public.vaults AS v WHERE v.id = p_vault_id),
    'tags', COALESCE(
      (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.vault_id IS NULL, t.name, t.id)
       FROM public.tags AS t
       WHERE t.vault_id = p_vault_id OR (t.user_id = (SELECT auth.uid()) AND t.vault_id IS NULL)), '[]'::jsonb),
    'vault_shares', COALESCE(
      (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.created_at, s.id)
       FROM public.vault_shares AS s WHERE s.vault_id = p_vault_id), '[]'::jsonb),
    'paper_count', (SELECT count(*) FROM public.readable_vault_publications AS vp WHERE vp.vault_id = p_vault_id),
    'last_update', (
      SELECT jsonb_build_object('updated_at', vp.updated_at, 'updated_by', COALESCE(vp.updated_by, vp.created_by))
      FROM public.readable_vault_publications AS vp
      WHERE vp.vault_id = p_vault_id
      ORDER BY vp.updated_at DESC, vp.id
      LIMIT 1)
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_codex_topics(p_query text DEFAULT NULL::text, p_limit integer DEFAULT 12)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  q text := NULLIF(lower(p_query), '');
  -- The query's longest word. A topic containing the query contains it too, and so does the
  -- keyword or tag name it came from, since normalizing only changes hyphens and whitespace. Most
  -- keywords fail this cheap test, so only the rest need normalizing.
  needle text := '';
  vault_ids uuid[];
  paper_ids uuid[];
  result jsonb;
BEGIN
  IF q IS NOT NULL THEN
    needle := COALESCE((SELECT w FROM regexp_split_to_table(q, '[\s-]+') AS w ORDER BY length(w) DESC LIMIT 1), '');
  END IF;
  vault_ids := ARRAY(SELECT v.id FROM public.vaults AS v WHERE v.visibility = 'public');
  paper_ids := ARRAY(SELECT vp.id FROM public.readable_vault_publications AS vp WHERE vp.vault_id = ANY (vault_ids));

  WITH links AS (
    SELECT pt.vault_publication_id AS paper_id, pt.tag_id FROM public.tag_links_for_papers(paper_ids, '{}') AS pt
  ),
  keyword_mentions AS (
    SELECT vp.id AS paper_id, k AS keyword
    FROM public.readable_vault_publications AS vp, unnest(vp.keywords) AS k
    WHERE vp.id = ANY (paper_ids) AND strpos(lower(k), needle) > 0
  ),
  -- Each distinct keyword and tag name is normalized and matched once, not once per paper.
  -- MATERIALIZED keeps Postgres from pushing the query's filter below the DISTINCT, which made it
  -- normalize every mention again.
  distinct_keywords AS MATERIALIZED (
    SELECT DISTINCT km.keyword FROM keyword_mentions AS km
  ),
  keyword_topics AS (
    SELECT n.keyword, n.topic
    FROM (SELECT d.keyword, btrim(regexp_replace(replace(lower(d.keyword), '-', ' '), '\s+', ' ', 'g')) AS topic
          FROM distinct_keywords AS d) AS n
    WHERE n.topic <> '' AND (q IS NULL OR strpos(n.topic, q) > 0)
  ),
  tag_topics AS (
    SELECT n.id, n.topic
    FROM (SELECT t.id, btrim(regexp_replace(replace(lower(t.name), '-', ' '), '\s+', ' ', 'g')) AS topic
          FROM public.tags AS t
          WHERE t.id = ANY (ARRAY(SELECT DISTINCT l.tag_id FROM links AS l)) AND strpos(lower(t.name), needle) > 0) AS n
    WHERE n.topic <> '' AND (q IS NULL OR strpos(n.topic, q) > 0)
  ),
  -- Distinct (paper, topic) pairs, so counting them counts papers.
  mentions AS (
    SELECT km.paper_id, kt.topic FROM keyword_mentions AS km JOIN keyword_topics AS kt ON kt.keyword = km.keyword
    UNION
    SELECT l.paper_id, tt.topic FROM links AS l JOIN tag_topics AS tt ON tt.id = l.tag_id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('topic', c.topic, 'papers', c.papers) ORDER BY c.papers DESC, c.topic), '[]'::jsonb)
    INTO result
  FROM (
    SELECT m.topic, count(*) AS papers
    FROM mentions AS m
    GROUP BY m.topic
    ORDER BY papers DESC, m.topic
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 12), 1), 100)
  ) AS c;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_codex_vaults(p_search text DEFAULT NULL::text, p_category text DEFAULT NULL::text, p_limit integer DEFAULT 36, p_after_updated_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_after_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  q text := NULLIF(lower(p_search), '');
  page_size integer := LEAST(GREATEST(COALESCE(p_limit, 36), 1), 200);
  total bigint;
  page_ids uuid[];
  has_more boolean;
  last_updated_at timestamptz;
  result jsonb;
BEGIN
  WITH matched AS (
    SELECT v.id, v.updated_at
    FROM public.vaults AS v
    WHERE v.visibility = 'public'
      AND (p_category IS NULL OR v.category = p_category)
      AND (q IS NULL
           OR strpos(lower(v.name), q) > 0
           OR strpos(lower(COALESCE(v.description, '')), q) > 0
           OR strpos(lower(COALESCE(v.abstract, '')), q) > 0
           OR strpos(lower(COALESCE(v.category, '')), q) > 0)
  )
  SELECT (SELECT count(*) FROM matched),
         ARRAY(SELECT m.id FROM matched AS m
               WHERE p_after_updated_at IS NULL OR (m.updated_at, m.id) < (p_after_updated_at, p_after_id)
               ORDER BY m.updated_at DESC, m.id DESC
               LIMIT page_size + 1)
    INTO total, page_ids;

  has_more := cardinality(page_ids) > page_size;
  IF has_more THEN
    page_ids := page_ids[1:page_size];
    SELECT v.updated_at INTO last_updated_at FROM public.vaults AS v WHERE v.id = page_ids[page_size];
  END IF;

  SELECT jsonb_build_object(
    'vaults', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(v) || jsonb_build_object(
          'publication_count', COALESCE(papers.n, 0),
          'favorites_count', COALESCE(favorites.n, 0),
          'fork_count', COALESCE(forks.n, 0),
          'is_fork', EXISTS (SELECT 1 FROM public.vault_forks AS f WHERE f.forked_vault_id = v.id),
          'stats', (SELECT to_jsonb(s) FROM public.vault_stats AS s WHERE s.vault_id = v.id),
          'owner', (SELECT jsonb_build_object('display_name', p.display_name, 'avatar_url', p.avatar_url, 'username', p.username)
                    FROM public.profiles AS p WHERE p.user_id = v.user_id))
        ORDER BY v.updated_at DESC, v.id DESC)
      FROM public.vaults AS v
      LEFT JOIN (SELECT vp.vault_id, count(*) AS n FROM public.readable_vault_publications AS vp
                 WHERE vp.vault_id = ANY (page_ids) GROUP BY vp.vault_id) AS papers ON papers.vault_id = v.id
      LEFT JOIN (SELECT f.vault_id, count(*) AS n FROM public.vault_favorites AS f
                 WHERE f.vault_id = ANY (page_ids) GROUP BY f.vault_id) AS favorites ON favorites.vault_id = v.id
      LEFT JOIN (SELECT f.original_vault_id AS vault_id, count(*) AS n FROM public.vault_forks AS f
                 WHERE f.original_vault_id = ANY (page_ids) GROUP BY f.original_vault_id) AS forks ON forks.vault_id = v.id
      WHERE v.id = ANY (page_ids)), '[]'::jsonb),
    'total', total,
    'next', CASE WHEN has_more THEN jsonb_build_object('updated_at', last_updated_at, 'id', page_ids[page_size]) END,
    'categories', CASE WHEN p_after_updated_at IS NULL THEN COALESCE((
      SELECT jsonb_agg(c.category ORDER BY c.latest DESC, c.category)
      FROM (SELECT v.category, max(v.updated_at) AS latest
            FROM public.vaults AS v
            WHERE v.visibility = 'public' AND v.category <> ''
            GROUP BY v.category) AS c), '[]'::jsonb) END
  ) INTO result;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.codex_topic_matches(p_topic text)
 RETURNS TABLE(id uuid, paper jsonb, vault_id uuid, tag_ids uuid[], signals jsonb, direct boolean, citations integer)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
  public_ids := ARRAY(SELECT vp.id FROM public.readable_vault_publications AS vp WHERE vp.vault_id = ANY (vault_ids));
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
    JOIN public.readable_vault_publications AS vp
      ON vp.id = CASE WHEN r.publication_id = ANY (candidate_ids) THEN r.related_publication_id ELSE r.publication_id END
    WHERE vp.vault_id = ANY (vault_ids));

  RETURN QUERY
  WITH papers AS MATERIALIZED (
    SELECT vp.id, vp.vault_id, vp.keywords,
           to_jsonb(vp) || jsonb_build_object('reading_state', 'unread', 'important', false) AS paper
    FROM public.readable_vault_publications AS vp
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
           COALESCE(ts.signals, '[]'::jsonb) || COALESCE(ks.signals, '[]'::jsonb) AS signals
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
$function$;

CREATE OR REPLACE FUNCTION public.copy_publication_to_vault(pub_id uuid, target_vault_id uuid, user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    new_pub_id UUID;
    pub_record publications%ROWTYPE;
    source_record vault_publications%ROWTYPE;
BEGIN
    -- Get the canonical publication row.
    SELECT * INTO pub_record FROM publications WHERE id = pub_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Publication not found';
    END IF;

    -- Standard bibliographic metadata is mostly static/canonical. When the
    -- canonical row is sparse, use the richest accessible vault instance for the
    -- same original publication as a fallback. Vault-local fields (notes, tags,
    -- and vault membership) intentionally do not get merged here.
    SELECT * INTO source_record
    FROM readable_vault_publications
    WHERE original_publication_id = pub_id
    ORDER BY
        (
            (CASE WHEN title IS NOT NULL AND btrim(title) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN authors IS NOT NULL AND cardinality(authors) > 0 THEN 1 ELSE 0 END) +
            (CASE WHEN year IS NOT NULL THEN 1 ELSE 0 END) +
            (CASE WHEN journal IS NOT NULL AND btrim(journal) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN volume IS NOT NULL AND btrim(volume) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN issue IS NOT NULL AND btrim(issue) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN pages IS NOT NULL AND btrim(pages) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN doi IS NOT NULL AND btrim(doi) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN url IS NOT NULL AND btrim(url) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN abstract IS NOT NULL AND btrim(abstract) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN pdf_url IS NOT NULL AND btrim(pdf_url) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN bibtex_key IS NOT NULL AND btrim(bibtex_key) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN publication_type IS NOT NULL AND btrim(publication_type) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN booktitle IS NOT NULL AND btrim(booktitle) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN chapter IS NOT NULL AND btrim(chapter) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN edition IS NOT NULL AND btrim(edition) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN editor IS NOT NULL AND cardinality(editor) > 0 THEN 1 ELSE 0 END) +
            (CASE WHEN howpublished IS NOT NULL AND btrim(howpublished) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN institution IS NOT NULL AND btrim(institution) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN number IS NOT NULL AND btrim(number) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN organization IS NOT NULL AND btrim(organization) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN publisher IS NOT NULL AND btrim(publisher) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN school IS NOT NULL AND btrim(school) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN series IS NOT NULL AND btrim(series) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN type IS NOT NULL AND btrim(type) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN eid IS NOT NULL AND btrim(eid) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN isbn IS NOT NULL AND btrim(isbn) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN issn IS NOT NULL AND btrim(issn) <> '' THEN 1 ELSE 0 END) +
            (CASE WHEN keywords IS NOT NULL AND cardinality(keywords) > 0 THEN 1 ELSE 0 END)
        ) DESC,
        updated_at DESC NULLS LAST,
        created_at DESC NULLS LAST
    LIMIT 1;

    -- Insert a copy into vault_publications using canonical values first, then
    -- best-available instance metadata. Notes are vault-local, so new vault
    -- copies start with null notes instead of inheriting another vault's notes.
    INSERT INTO vault_publications (
        vault_id, original_publication_id, title, authors, year, journal, volume, issue,
        pages, doi, url, abstract, pdf_url, bibtex_key, publication_type, notes,
        booktitle, chapter, edition, editor, howpublished, institution, number,
        organization, publisher, school, series, type, eid, isbn, issn, keywords,
        created_by, version
    )
    VALUES (
        target_vault_id, pub_id,
        COALESCE(NULLIF(pub_record.title, ''), NULLIF(source_record.title, '')),
        COALESCE(NULLIF(pub_record.authors, '{}'::text[]), NULLIF(source_record.authors, '{}'::text[]), '{}'::text[]),
        COALESCE(pub_record.year, source_record.year),
        COALESCE(NULLIF(pub_record.journal, ''), NULLIF(source_record.journal, '')),
        COALESCE(NULLIF(pub_record.volume, ''), NULLIF(source_record.volume, '')),
        COALESCE(NULLIF(pub_record.issue, ''), NULLIF(source_record.issue, '')),
        COALESCE(NULLIF(pub_record.pages, ''), NULLIF(source_record.pages, '')),
        COALESCE(NULLIF(pub_record.doi, ''), NULLIF(source_record.doi, '')),
        COALESCE(NULLIF(pub_record.url, ''), NULLIF(source_record.url, '')),
        COALESCE(NULLIF(pub_record.abstract, ''), NULLIF(source_record.abstract, '')),
        COALESCE(NULLIF(pub_record.pdf_url, ''), NULLIF(source_record.pdf_url, '')),
        COALESCE(NULLIF(pub_record.bibtex_key, ''), NULLIF(source_record.bibtex_key, '')),
        COALESCE(NULLIF(pub_record.publication_type, ''), NULLIF(source_record.publication_type, ''), 'article'),
        NULL,
        COALESCE(NULLIF(pub_record.booktitle, ''), NULLIF(source_record.booktitle, '')),
        COALESCE(NULLIF(pub_record.chapter, ''), NULLIF(source_record.chapter, '')),
        COALESCE(NULLIF(pub_record.edition, ''), NULLIF(source_record.edition, '')),
        COALESCE(NULLIF(pub_record.editor, '{}'::text[]), NULLIF(source_record.editor, '{}'::text[]), '{}'::text[]),
        COALESCE(NULLIF(pub_record.howpublished, ''), NULLIF(source_record.howpublished, '')),
        COALESCE(NULLIF(pub_record.institution, ''), NULLIF(source_record.institution, '')),
        COALESCE(NULLIF(pub_record.number, ''), NULLIF(source_record.number, '')),
        COALESCE(NULLIF(pub_record.organization, ''), NULLIF(source_record.organization, '')),
        COALESCE(NULLIF(pub_record.publisher, ''), NULLIF(source_record.publisher, '')),
        COALESCE(NULLIF(pub_record.school, ''), NULLIF(source_record.school, '')),
        COALESCE(NULLIF(pub_record.series, ''), NULLIF(source_record.series, '')),
        COALESCE(NULLIF(pub_record.type, ''), NULLIF(source_record.type, '')),
        COALESCE(NULLIF(pub_record.eid, ''), NULLIF(source_record.eid, '')),
        COALESCE(NULLIF(pub_record.isbn, ''), NULLIF(source_record.isbn, '')),
        COALESCE(NULLIF(pub_record.issn, ''), NULLIF(source_record.issn, '')),
        COALESCE(NULLIF(pub_record.keywords, '{}'::text[]), NULLIF(source_record.keywords, '{}'::text[]), '{}'::text[]),
        user_id, 1
    )
    RETURNING id INTO new_pub_id;

    RETURN new_pub_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.codex_public_papers_mentioning(p_topic text)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT vp.id
  FROM public.vault_publications AS vp
  JOIN public.vaults AS v ON v.id = vp.vault_id
  WHERE v.visibility = 'public' AND public.codex_keyword_topics(vp.keywords) @> ARRAY[p_topic];
$function$;

-- Policies that read papers as the caller, for public vaults, read through the view, so they keep
-- working once part 2 takes the table away from outsiders.
ALTER POLICY "Public: profiles of public vault actors are viewable by anon" ON public.profiles
USING (user_id IN (
  SELECT DISTINCT vp.updated_by
  FROM public.readable_vault_publications AS vp
  JOIN public.vaults AS v ON v.id = vp.vault_id
  WHERE v.visibility = 'public' AND vp.updated_by IS NOT NULL
  UNION
  SELECT DISTINCT vp.created_by
  FROM public.readable_vault_publications AS vp
  JOIN public.vaults AS v ON v.id = vp.vault_id
  WHERE v.visibility = 'public' AND vp.created_by IS NOT NULL
  UNION
  SELECT v.user_id FROM public.vaults AS v WHERE v.visibility = 'public'));

ALTER POLICY "publication_relations_select" ON public.publication_relations
USING (EXISTS (
  SELECT 1
  FROM public.readable_vault_publications AS vp
  JOIN public.vaults AS v ON vp.vault_id = v.id
  LEFT JOIN public.vault_shares AS vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
  WHERE (vp.id = publication_relations.publication_id OR vp.id = publication_relations.related_publication_id)
    AND (v.user_id = (SELECT auth.uid()) OR vs.shared_with_user_id IS NOT NULL OR v.visibility = 'public')));
