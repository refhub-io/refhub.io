-- Paging a vault's papers on the server (#295): list_vault_papers() and friends
-- (supabase/migrations/20261210000000_vault_paging.sql), against the local stack with test/seed.sh's
-- users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex owns a private vault V with five papers and a public vault Q with one; one of V's papers is
-- also in alex's vault W (two copies of one library paper). sara is a stranger. The filters must
-- behave as the browser's applyFilters() does, and the sort as comparePublications().
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'sara_kessler');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 2 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); v uuid; w uuid; q uuid; t_layout uuid; t_eval uuid; shared_lib uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('paging V', alex, 'private') RETURNING id INTO v;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('paging W', alex, 'private') RETURNING id INTO w;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('paging Q', alex, 'public') RETURNING id INTO q;
  PERFORM public.create_vault_publication_as(v, '{"title": "Alpha Layouts", "authors": ["Zed Zimmer"], "year": 2019, "journal": "TVCG", "doi": "10.1/alpha"}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(v, '{"title": "beta graphs", "authors": ["Ann Abel", "Bob Bell"], "year": 2021, "journal": "EuroVis"}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(v, '{"title": "Gamma Study", "authors": ["Cid Cole"], "journal": "CHI", "notes": "read me"}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(v, '{"title": "Delta Survey", "authors": [], "year": 2015}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(v, '{"title": "Epsilon Graph Drawing", "authors": ["Dee Dunn"], "year": 2023, "journal": "GD"}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(q, '{"title": "Public Paper"}'::jsonb, '{}', alex);
  -- Delta in W too: a second copy of the same library paper.
  SELECT original_publication_id INTO shared_lib FROM public.vault_publications WHERE vault_id = v AND title = 'Delta Survey';
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, authors, created_by) VALUES (w, shared_lib, 'Delta Survey', '{}', alex);
  -- Distinct created_at, oldest first in the order added, and reading states.
  UPDATE public.vault_publications SET created_at = now() - make_interval(mins => CASE title
    WHEN 'Alpha Layouts' THEN 5 WHEN 'beta graphs' THEN 4 WHEN 'Gamma Study' THEN 3 WHEN 'Delta Survey' THEN 2 ELSE 1 END)
  WHERE vault_id = v;
  UPDATE public.vault_publications SET reading_state = 'read', important = true WHERE vault_id = v AND title = 'Gamma Study';
  UPDATE public.vault_publications SET reading_state = 'skimmed' WHERE vault_id = v AND title = 'beta graphs';
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (alex, v, 'layout') RETURNING id INTO t_layout;
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (alex, v, 'evaluation') RETURNING id INTO t_eval;
  INSERT INTO public.publication_tags (vault_publication_id, tag_id)
    SELECT vp.id, t_layout FROM public.vault_publications vp WHERE vp.vault_id = v AND vp.title IN ('Alpha Layouts', 'Epsilon Graph Drawing');
  INSERT INTO public.publication_tags (vault_publication_id, tag_id)
    SELECT vp.id, t_eval FROM public.vault_publications vp WHERE vp.vault_id = v AND vp.title = 'Gamma Study';
  INSERT INTO fx VALUES ('V', v), ('W', w), ('Q', q), ('layout', t_layout), ('evaluation', t_eval);
END $$;
GRANT SELECT ON fx, who TO authenticated, anon;

-- Runs a query returning jsonb as a user (or signed out, with p_user null).
CREATE FUNCTION pg_temp.as_json(p_user text, p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE result jsonb;
BEGIN
  IF p_user IS NULL THEN
    PERFORM set_config('request.jwt.claims', '{"role": "anon"}', true);
    PERFORM set_config('request.jwt.claim.sub', '', true);
    EXECUTE 'SET LOCAL ROLE anon';
  ELSE
    PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
  END IF;
  EXECUTE p_sql INTO result;
  EXECUTE 'RESET ROLE';
  RETURN result;
END $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
-- The titles of one page, in order, for alex.
CREATE FUNCTION pg_temp.titles(p_filters text DEFAULT '[]', p_sort text DEFAULT 'created', p_dir text DEFAULT 'desc', p_query text DEFAULT NULL, p_user text DEFAULT 'alex_chen', p_vault text DEFAULT 'V')
RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(p->>'title', ' | ' ORDER BY ord), '')
  FROM jsonb_array_elements(pg_temp.as_json(p_user, format('SELECT public.list_vault_papers(%L, %L, %L::jsonb, %L, %L)',
    pg_temp.fx(p_vault), p_query, p_filters, p_sort, p_dir))->'papers') WITH ORDINALITY AS t(p, ord) $$;
CREATE FUNCTION pg_temp.rule(field text, op text, val text DEFAULT '') RETURNS text LANGUAGE sql AS $$
  SELECT json_build_array(json_build_object('field', field, 'operator', op, 'value', val))::text $$;

-- Sorting.
SELECT pg_temp.expect('recently added first by default',
  pg_temp.titles() = 'Epsilon Graph Drawing | Delta Survey | Gamma Study | beta graphs | Alpha Layouts');
SELECT pg_temp.expect('title ascending ignores case, as localeCompare does',
  pg_temp.titles('[]', 'title', 'asc') = 'Alpha Layouts | beta graphs | Delta Survey | Epsilon Graph Drawing | Gamma Study');
SELECT pg_temp.expect('year descending, a missing year counting as 0',
  pg_temp.titles('[]', 'year', 'desc') = 'Epsilon Graph Drawing | beta graphs | Alpha Layouts | Delta Survey | Gamma Study');
SELECT pg_temp.expect('authors ascending by first author, none counting as empty',
  pg_temp.titles('[]', 'authors', 'asc') = 'Delta Survey | beta graphs | Gamma Study | Epsilon Graph Drawing | Alpha Layouts');
SELECT pg_temp.expect('reading state ascending: unread, skimmed, read',
  pg_temp.titles('[]', 'reading_state', 'asc') LIKE '% | beta graphs | Gamma Study');

-- Paging: pages of two, chained by cursor, give the same order as one page.
DO $$
DECLARE cursor jsonb := NULL; page jsonb; all_titles text := ''; pages int := 0;
BEGIN
  LOOP
    page := pg_temp.as_json('alex_chen', format('SELECT public.list_vault_papers(%L, NULL, %L::jsonb, %L, %L, %L::jsonb, 2)', pg_temp.fx('V'), '[]', 'title', 'asc', cursor));
    pages := pages + 1;
    all_titles := all_titles || COALESCE((SELECT string_agg(p->>'title', ' | ' ORDER BY o) FROM jsonb_array_elements(page->'papers') WITH ORDINALITY AS t(p, o)), '') || ' | ';
    PERFORM pg_temp.expect(format('page %s reports the total, 5', pages), (page->>'total')::int = 5);
    cursor := page->'next_cursor';
    EXIT WHEN cursor IS NULL OR jsonb_typeof(cursor) = 'null' OR pages > 5;
  END LOOP;
  PERFORM pg_temp.expect('three pages of two cover every paper once, in order',
    pages = 3 AND all_titles = 'Alpha Layouts | beta graphs | Delta Survey | Epsilon Graph Drawing | Gamma Study | ');
END $$;

-- Search: title, authors or venue, case-insensitive.
SELECT pg_temp.expect('search matches title, author and venue', pg_temp.titles('[]', 'title', 'asc', 'GRAPH') = 'beta graphs | Epsilon Graph Drawing'
  AND pg_temp.titles('[]', 'title', 'asc', 'abel') = 'beta graphs' AND pg_temp.titles('[]', 'title', 'asc', 'eurovis') = 'beta graphs');

-- Filters, as applyFilters().
SELECT pg_temp.expect('title contains / not_contains / equals', pg_temp.titles(pg_temp.rule('title', 'contains', 'SURVEY')) = 'Delta Survey'
  AND pg_temp.titles(pg_temp.rule('title', 'not_contains', 'a'), 'title', 'asc') = ''
  AND pg_temp.titles(pg_temp.rule('title', 'equals', 'beta GRAPHS')) = 'beta graphs');
SELECT pg_temp.expect('authors contains matches any author', pg_temp.titles(pg_temp.rule('authors', 'contains', 'bell')) = 'beta graphs');
SELECT pg_temp.expect('authors is_empty', pg_temp.titles(pg_temp.rule('authors', 'is_empty')) = 'Delta Survey');
SELECT pg_temp.expect('year greater_than / less_than / equals, missing year as 0',
  pg_temp.titles(pg_temp.rule('year', 'greater_than', '2019'), 'title', 'asc') = 'beta graphs | Epsilon Graph Drawing'
  AND pg_temp.titles(pg_temp.rule('year', 'less_than', '2016'), 'title', 'asc') = 'Delta Survey | Gamma Study'
  AND pg_temp.titles(pg_temp.rule('year', 'equals', '2015')) = 'Delta Survey');
SELECT pg_temp.expect('year is_empty / not_equals', pg_temp.titles(pg_temp.rule('year', 'is_empty')) = 'Gamma Study'
  AND pg_temp.titles(pg_temp.rule('year', 'not_equals', '2015'), 'title', 'asc') = 'Alpha Layouts | beta graphs | Epsilon Graph Drawing | Gamma Study');
SELECT pg_temp.expect('journal is_not_empty', pg_temp.titles(pg_temp.rule('journal', 'is_not_empty'), 'title', 'asc') = 'Alpha Layouts | beta graphs | Epsilon Graph Drawing | Gamma Study');
SELECT pg_temp.expect('notes contains', pg_temp.titles(pg_temp.rule('notes', 'contains', 'READ')) = 'Gamma Study');
SELECT pg_temp.expect('reading_state equals / important equals',
  pg_temp.titles(pg_temp.rule('reading_state', 'equals', 'skimmed')) = 'beta graphs'
  AND pg_temp.titles(pg_temp.rule('important', 'equals', 'true')) = 'Gamma Study');
SELECT pg_temp.expect('tags contains / not_contains / is_empty',
  pg_temp.titles(pg_temp.rule('tags', 'contains', pg_temp.fx('layout')::text), 'title', 'asc') = 'Alpha Layouts | Epsilon Graph Drawing'
  AND pg_temp.titles(pg_temp.rule('tags', 'not_contains', pg_temp.fx('layout')::text), 'title', 'asc') = 'beta graphs | Delta Survey | Gamma Study'
  AND pg_temp.titles(pg_temp.rule('tags', 'is_empty'), 'title', 'asc') = 'beta graphs | Delta Survey');
SELECT pg_temp.expect('vault contains: the paper is also in W', pg_temp.titles(pg_temp.rule('vault', 'contains', pg_temp.fx('W')::text)) = 'Delta Survey');
SELECT pg_temp.expect('two rules both apply', pg_temp.titles(json_build_array(
    json_build_object('field', 'tags', 'operator', 'contains', 'value', pg_temp.fx('layout')),
    json_build_object('field', 'year', 'operator', 'greater_than', 'value', '2020'))::text) = 'Epsilon Graph Drawing');

-- Totals, ids and tag counts cover the whole vault, not the page.
SELECT pg_temp.expect('total counts every match, past the page',
  (pg_temp.as_json('alex_chen', format('SELECT public.list_vault_papers(%L, NULL, %L::jsonb, %L, %L, NULL, 1)', pg_temp.fx('V'), '[]', 'created', 'desc'))->>'total')::int = 5);
SELECT pg_temp.expect('vault_paper_ids lists every match',
  (SELECT cardinality(public.vault_paper_ids(pg_temp.fx('V'), 'graph'))) = 2);
SELECT pg_temp.expect('tag counts over the whole vault',
  pg_temp.as_json('alex_chen', format('SELECT public.vault_tag_counts(%L)', pg_temp.fx('V'))) = jsonb_build_object(pg_temp.fx('layout'), 2, pg_temp.fx('evaluation'), 1));
SELECT pg_temp.expect('a page carries its own tag links',
  jsonb_array_length(pg_temp.as_json('alex_chen', format('SELECT public.list_vault_papers(%L, NULL, %L::jsonb, %L, %L)', pg_temp.fx('V'), '[]', 'title', 'asc'))->'tag_links') = 3);

-- Access: the caller's own, as for reading the vault.
SELECT pg_temp.expect('a stranger sees nothing of a private vault',
  (pg_temp.as_json('sara_kessler', format('SELECT public.list_vault_papers(%L)', pg_temp.fx('V')))->>'total')::int = 0
  AND pg_temp.as_json('sara_kessler', format('SELECT public.vault_tag_counts(%L)', pg_temp.fx('V'))) = '{}'::jsonb);
SELECT pg_temp.expect('a signed-out visitor can page a public vault', pg_temp.titles('[]', 'created', 'desc', NULL, NULL, 'Q') = 'Public Paper');
SELECT pg_temp.expect('get_vault_meta counts every paper and has the latest update',
  (pg_temp.as_json('alex_chen', format('SELECT public.get_vault_meta(%L)', pg_temp.fx('V')))->>'paper_count')::int = 5
  AND (pg_temp.as_json('alex_chen', format('SELECT public.get_vault_meta(%L)', pg_temp.fx('V')))->'last_update'->>'updated_at') IS NOT NULL
  AND (pg_temp.as_json('sara_kessler', format('SELECT public.get_vault_meta(%L)', pg_temp.fx('V')))->>'paper_count')::int = 0);
SELECT pg_temp.expect('get_vault_meta returns the vault, its tags and shares',
  (pg_temp.as_json('alex_chen', format('SELECT public.get_vault_meta(%L)', pg_temp.fx('V')))->'vault'->>'name') = 'paging V'
  AND jsonb_array_length(pg_temp.as_json('alex_chen', format('SELECT public.get_vault_meta(%L)', pg_temp.fx('V')))->'tags') >= 2);

ROLLBACK;
