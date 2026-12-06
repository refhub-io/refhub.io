-- A Codex topic's papers a page at a time (#295): list_codex_topic_papers(),
-- get_codex_topic_summary() and codex_topic_matches()
-- (supabase/migrations/20261216000000_codex_topic_paging.sql), against the local stack with
-- test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex's public vault P: "Alpha" tagged "Zeta Topic", "Beta" with the keyword "zeta-topic",
-- "Gamma" whose notes mention it, "Delta" related to Alpha and Beta, "Eps" unrelated. alex's
-- private vault H: "Hidden", tagged "Zeta Topic" and related to Alpha. The matching must be
-- the browser's (matchPublicationsForTopic), as the parity check in the PR compared.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p WHERE p.username IN ('alex_chen');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 1 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;

DO $$
DECLARE alex uuid := (SELECT user_id FROM who); p uuid; h uuid; tag uuid; htag uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility, public_slug) VALUES ('codex P', alex, 'public', 'codex-paging-p') RETURNING id INTO p;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('codex H', alex, 'private') RETURNING id INTO h;
  INSERT INTO public.vault_publications (vault_id, title, authors, year, created_by, created_at) VALUES
    (p, 'Alpha', '{"Ann"}', 2020, alex, now() - interval '5 minutes'),
    (p, 'Beta', '{"Bob"}', 2021, alex, now() - interval '4 minutes'),
    (p, 'Gamma', '{"Cid"}', 2019, alex, now() - interval '400 days'),
    (p, 'Delta', '{"Dee"}', 2018, alex, now() - interval '2 minutes'),
    (p, 'Eps', '{"Eve"}', 2017, alex, now() - interval '1 minute'),
    (h, 'Hidden', '{"Hal"}', 2022, alex, now());
  UPDATE public.vault_publications SET keywords = ARRAY['zeta-topic', 'second theme'] WHERE vault_id = p AND title = 'Beta';
  UPDATE public.vault_publications SET notes = 'we revisit ZETA TOPIC here' WHERE vault_id = p AND title = 'Gamma';
  INSERT INTO fx SELECT lower(title), id FROM public.vault_publications WHERE vault_id IN (p, h);
  INSERT INTO fx VALUES ('P', p), ('H', h);
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (alex, p, 'Zeta Topic') RETURNING id INTO tag;
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (alex, h, 'Zeta Topic') RETURNING id INTO htag;
  INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (pg_temp.fx('alpha'), tag), (pg_temp.fx('hidden'), htag);
  INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by) VALUES
    (pg_temp.fx('alpha'), pg_temp.fx('delta'), 'cites', alex),
    (pg_temp.fx('delta'), pg_temp.fx('beta'), 'cites', alex),
    (pg_temp.fx('hidden'), pg_temp.fx('alpha'), 'cites', alex);
  INSERT INTO fx VALUES ('tag', tag);
END $$;
GRANT SELECT ON fx, who TO anon, authenticated;

-- Runs a query returning jsonb signed out, as a Codex visitor.
CREATE FUNCTION pg_temp.anon_json(p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE result jsonb;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role": "anon"}', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  EXECUTE 'SET LOCAL ROLE anon';
  EXECUTE p_sql INTO result;
  EXECUTE 'RESET ROLE';
  RETURN result;
END $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
CREATE FUNCTION pg_temp.titles(p_direct boolean, p_sort text DEFAULT 'title', p_dir text DEFAULT 'asc', p_query text DEFAULT NULL, p_filters text DEFAULT '[]', p_after text DEFAULT NULL, p_limit int DEFAULT 100) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(p->>'title', ' | ' ORDER BY o), '')
  FROM jsonb_array_elements(pg_temp.anon_json(format('SELECT public.list_codex_topic_papers(%L, %L, %L, %L::jsonb, %L, %L, %L::jsonb, %s)',
    'Zeta-Topic', p_direct, p_query, p_filters, p_sort, p_dir, p_after, p_limit))->'papers') WITH ORDINALITY AS t(p, o) $$;
CREATE FUNCTION pg_temp.page(p_direct boolean) RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.anon_json(format('SELECT public.list_codex_topic_papers(%L, %L)', 'zeta topic', p_direct)) $$;

-- What matches, and why.
SELECT pg_temp.expect('normalize_topic lowercases and treats hyphens as spaces', public.normalize_topic('  Zeta-Topic  ') = 'zeta topic');
SELECT pg_temp.expect('a tag, a keyword or notes match directly; a private vault''s paper never shows',
  pg_temp.titles(true) = 'Alpha | Beta | Gamma');
SELECT pg_temp.expect('each direct match says why: the tag, the keyword as written, notes without the notes',
  (SELECT s->(pg_temp.fx('alpha')::text) = '[{"type": "tag", "value": "Zeta Topic"}]'::jsonb
      AND s->(pg_temp.fx('beta')::text) = '[{"type": "keyword", "value": "zeta-topic"}]'::jsonb
      AND s->(pg_temp.fx('gamma')::text) = '[{"type": "notes", "snippet": ""}]'::jsonb
   FROM (SELECT pg_temp.page(true)->'signals' AS s) AS t));
SELECT pg_temp.expect('a public paper related to direct matches is listed apart, citing each once; unrelated ones aren''t',
  pg_temp.titles(false) = 'Delta'
  AND jsonb_array_length(pg_temp.page(false)->'signals'->(pg_temp.fx('delta')::text)) = 2);
SELECT pg_temp.expect('a direct match counts the related papers matching through it',
  (pg_temp.page(true)->'citations'->>(pg_temp.fx('alpha')::text))::int = 1
  AND (pg_temp.page(true)->'citations'->>(pg_temp.fx('gamma')::text))::int = 0);
SELECT pg_temp.expect('the page shows every paper unread and not important',
  (SELECT bool_and(p->>'reading_state' = 'unread' AND (p->>'important')::boolean = false) FROM jsonb_array_elements(pg_temp.page(true)->'papers') AS p));

-- The list's search, filters, sorts and pages.
SELECT pg_temp.expect('year descending, and a search within the topic',
  pg_temp.titles(true, 'year', 'desc') = 'Beta | Alpha | Gamma' AND pg_temp.titles(true, 'title', 'asc', 'bob') = 'Beta');
SELECT pg_temp.expect('a tag filter uses the paper''s tags',
  pg_temp.titles(true, 'title', 'asc', NULL, json_build_array(json_build_object('field', 'tags', 'operator', 'contains', 'value', pg_temp.fx('tag')))::text) = 'Alpha');
SELECT pg_temp.expect('pages of two chain by cursor, with the total on each',
  (SELECT pg_temp.titles(true, 'title', 'asc', NULL, '[]', NULL, 2) = 'Alpha | Beta'
      AND pg_temp.titles(true, 'title', 'asc', NULL, '[]', (first->'next_cursor')::text, 2) = 'Gamma'
      AND (first->>'total')::int = 3
   FROM (SELECT pg_temp.anon_json(format('SELECT public.list_codex_topic_papers(%L, true, NULL, ''[]'', ''title'', ''asc'', NULL, 2)', 'zeta topic')) AS first) AS t));

-- The summary.
SELECT pg_temp.expect('the summary counts both lists, the new ones, and the other topics the matches carry',
  (SELECT (s->>'direct_total')::int = 3 AND (s->>'related_total')::int = 1 AND (s->>'new_in_30_days')::int = 2
      AND s->'related_topics' = '["second theme"]'::jsonb
      AND s->'vaults' @> jsonb_build_array(jsonb_build_object('id', pg_temp.fx('P')))
      AND NOT s->'vaults' @> jsonb_build_array(jsonb_build_object('id', pg_temp.fx('H')))
      AND s->'popularity'->(pg_temp.fx('P')::text) = '{"favorites": 0, "forks": 0}'::jsonb
      AND s->'curators' ? (SELECT user_id::text FROM who)
   FROM (SELECT pg_temp.anon_json(format('SELECT public.get_codex_topic_summary(%L)', 'zeta topic')) AS s) AS t));
SELECT pg_temp.expect('an empty or unknown topic matches nothing',
  (pg_temp.anon_json('SELECT public.get_codex_topic_summary('''')')->>'direct_total')::int = 0
  AND (pg_temp.anon_json('SELECT public.list_codex_topic_papers(''no such topic anywhere'')')->>'total')::int = 0);

ROLLBACK;
