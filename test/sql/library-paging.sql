-- Paging "all papers" on the server (#295): list_library_papers() and friends
-- (supabase/migrations/20261212000000_library_paging.sql and 20261219000000_faster_library_paging.sql),
-- and library_filter_counts() (20261213000000_library_filter_counts.sql), against the local stack
-- with test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex's library already holds the demo papers, so each check narrows the list to the vaults made
-- here with a vault filter. alex owns vaults V (three papers) and W; Delta is in both, as two
-- copies of one library paper. V is shared with sara, who has her own, newer copy of Alpha in her
-- vault S, with a title only. tom is a stranger. The list must be the one the browser builds
-- (buildAllPublications), as the parity check in the PR compared.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'sara_kessler', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 3 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); sara uuid := pg_temp.uid('sara_kessler');
  v uuid; w uuid; s uuid; t_layout uuid; alpha_lib uuid; delta_lib uuid; alpha_copy uuid; beta_copy uuid; sara_copy uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('library V', alex, 'private') RETURNING id INTO v;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('library W', alex, 'private') RETURNING id INTO w;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('library S', sara, 'private') RETURNING id INTO s;
  PERFORM public.create_vault_publication_as(v, '{"title": "Alpha Layouts", "authors": ["Zed Zimmer"], "year": 2019, "journal": "TVCG"}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(v, '{"title": "beta graphs", "authors": ["Ann Abel"], "year": 2021, "journal": "EuroVis"}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(v, '{"title": "Delta Survey", "authors": [], "year": 2015}'::jsonb, '{}', alex);
  SELECT id, original_publication_id INTO alpha_copy, alpha_lib FROM public.vault_publications WHERE vault_id = v AND title = 'Alpha Layouts';
  SELECT id INTO beta_copy FROM public.vault_publications WHERE vault_id = v AND title = 'beta graphs';
  SELECT original_publication_id INTO delta_lib FROM public.vault_publications WHERE vault_id = v AND title = 'Delta Survey';
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, authors, created_by) VALUES (w, delta_lib, 'Delta Survey', '{}', alex);
  UPDATE public.vault_publications SET created_at = now() - make_interval(mins => CASE title
    WHEN 'Alpha Layouts' THEN 3 WHEN 'beta graphs' THEN 2 ELSE 1 END) WHERE vault_id IN (v, w);
  -- The library papers too: alex's entries are those, and sort by their own dates.
  UPDATE public.publications SET created_at = now() - make_interval(mins => CASE title
    WHEN 'Alpha Layouts' THEN 3 WHEN 'beta graphs' THEN 2 ELSE 1 END)
  WHERE id IN (SELECT original_publication_id FROM public.vault_publications WHERE vault_id = v);
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (alex, v, 'layout') RETURNING id INTO t_layout;
  INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (alpha_copy, t_layout);
  INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by) VALUES (alpha_copy, beta_copy, 'cites', alex);
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, shared_with_email, shared_by, role) VALUES (v, sara, 'sara.kessler@refhub.dev', alex, 'viewer');
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, authors, created_by) VALUES (s, alpha_lib, 'Alpha (sara''s copy)', '{}', sara)
    RETURNING id INTO sara_copy;
  INSERT INTO fx VALUES ('V', v), ('W', w), ('S', s), ('layout', t_layout), ('alpha_lib', alpha_lib), ('delta_lib', delta_lib), ('sara_copy', sara_copy);
END $$;
GRANT SELECT ON fx, who TO authenticated, anon;

-- Runs a query returning jsonb as a user.
CREATE FUNCTION pg_temp.as_json(p_user text, p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE result jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  EXECUTE p_sql INTO result;
  EXECUTE 'RESET ROLE';
  RETURN result;
END $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
-- Only the entries in these vaults.
CREATE FUNCTION pg_temp.in_vaults(VARIADIC names text[]) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN cardinality(names) = 1
    THEN json_build_array(json_build_object('field', 'vault', 'operator', 'equals', 'value', pg_temp.fx(names[1])))::text
    ELSE '[]' END $$;
CREATE FUNCTION pg_temp.page(p_user text, p_vault text, p_sort text DEFAULT 'created', p_dir text DEFAULT 'desc', p_query text DEFAULT NULL, p_after text DEFAULT NULL, p_limit int DEFAULT 100)
RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.as_json(p_user, format('SELECT public.list_library_papers(%L, %L::jsonb, %L, %L, %L::jsonb, %s)',
    p_query, pg_temp.in_vaults(p_vault), p_sort, p_dir, p_after, p_limit)) $$;
CREATE FUNCTION pg_temp.titles(page jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(p->>'title', ' | ' ORDER BY ord), '') FROM jsonb_array_elements(page->'papers') WITH ORDINALITY AS t(p, ord) $$;
CREATE FUNCTION pg_temp.entry(page jsonb, p_title text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT p FROM jsonb_array_elements(page->'papers') AS p WHERE p->>'title' = p_title $$;

-- One entry per library paper.
SELECT pg_temp.expect('a paper in two vaults is one entry, newest first by default',
  pg_temp.titles(pg_temp.page('alex_chen', 'W')) = 'Delta Survey'
  AND pg_temp.titles(pg_temp.page('alex_chen', 'V')) = 'Delta Survey | beta graphs | Alpha Layouts');
SELECT pg_temp.expect('the entry is the library paper, with both vaults and both copies',
  (SELECT (pg_temp.entry(pg, 'Delta Survey')->>'id')::uuid = pg_temp.fx('delta_lib')
     AND (pg_temp.entry(pg, 'Delta Survey')->>'is_library_record')::boolean
     AND jsonb_array_length(pg->'vaults'->(pg_temp.fx('delta_lib')::text)) = 2
     AND jsonb_array_length(pg->'copies'->(pg_temp.fx('delta_lib')::text)) = 2
   FROM pg_temp.page('alex_chen', 'V') AS pg));

-- Sorting, paging and search, as the vault list.
SELECT pg_temp.expect('title ascending ignores case',
  pg_temp.titles(pg_temp.page('alex_chen', 'V', 'title', 'asc')) = 'Alpha Layouts | beta graphs | Delta Survey');
DO $$
DECLARE first jsonb := pg_temp.page('alex_chen', 'V', 'title', 'asc', NULL, NULL, 2); second jsonb;
BEGIN
  second := pg_temp.page('alex_chen', 'V', 'title', 'asc', NULL, (first->'next_cursor')::text, 2);
  PERFORM pg_temp.expect('two pages, chained by cursor, cover the three in order, with the total on each',
    pg_temp.titles(first) = 'Alpha Layouts | beta graphs' AND pg_temp.titles(second) = 'Delta Survey'
    AND (first->>'total')::int = 3 AND (second->>'total')::int = 3 AND jsonb_typeof(second->'next_cursor') = 'null');
END $$;
SELECT pg_temp.expect('search matches title, author and venue',
  pg_temp.titles(pg_temp.page('alex_chen', 'V', 'title', 'asc', 'GRAPHS')) = 'beta graphs'
  AND pg_temp.titles(pg_temp.page('alex_chen', 'V', 'title', 'asc', 'zimmer')) = 'Alpha Layouts'
  AND pg_temp.titles(pg_temp.page('alex_chen', 'V', 'title', 'asc', 'eurovis')) = 'beta graphs');

-- Tags and relations made on a copy count for its entry.
SELECT pg_temp.expect('a tag on a copy is on its entry, and in the tag counts',
  (SELECT pg->'tags'->(pg_temp.fx('alpha_lib')::text) = jsonb_build_array(pg_temp.fx('layout')) FROM pg_temp.page('alex_chen', 'V') AS pg)
  AND (pg_temp.as_json('alex_chen', 'SELECT public.library_tag_counts()')->>(pg_temp.fx('layout')::text))::int = 1);
SELECT pg_temp.expect('a tag filter finds the tagged entry',
  pg_temp.as_json('alex_chen', format('SELECT to_jsonb(public.library_paper_ids(NULL, %L::jsonb))',
    json_build_array(json_build_object('field', 'tags', 'operator', 'contains', 'value', pg_temp.fx('layout')))::text))
  = jsonb_build_array(pg_temp.fx('alpha_lib')));
SELECT pg_temp.expect('a relation between two copies counts once for each entry',
  (SELECT (pg->'relation_counts'->>(pg_temp.fx('alpha_lib')::text))::int = 1 AND pg->'relation_counts'->>(pg_temp.fx('delta_lib')::text) IS NULL
   FROM pg_temp.page('alex_chen', 'V') AS pg));

-- The page's stored Drive PDFs come with it (20261219000000_faster_library_paging.sql): a library
-- paper's under its id; one still pending doesn't count.
INSERT INTO public.publication_pdf_assets (user_id, publication_id, storage_provider, stored_pdf_url, status)
VALUES (pg_temp.uid('alex_chen'), pg_temp.fx('alpha_lib'), 'google_drive', 'https://drive.example/alpha', 'stored'),
       (pg_temp.uid('alex_chen'), pg_temp.fx('delta_lib'), 'google_drive', 'https://drive.example/delta', 'pending');
SELECT pg_temp.expect('a page carries its stored PDFs',
  (SELECT jsonb_path_query_array(pg->'pdf_assets', '$[*].stored_pdf_url') = '["https://drive.example/alpha"]'::jsonb
     AND pg->'pdf_assets'->0->>'publication_id' = pg_temp.fx('alpha_lib')::text
   FROM pg_temp.page('alex_chen', 'V') AS pg));

-- Without the paper JSON (tag counts, select all with no search or filter), the same entries.
SELECT pg_temp.expect('entries without the paper JSON are the same entries, with no paper',
  pg_temp.as_json('alex_chen', 'SELECT jsonb_agg(jsonb_build_array(e.entry_id, e.is_library_record, e.copy_ids, e.vault_ids, e.tag_ids) ORDER BY e.entry_id) FROM public.library_entries(true) AS e')
  = pg_temp.as_json('alex_chen', 'SELECT jsonb_agg(jsonb_build_array(e.entry_id, e.is_library_record, e.copy_ids, e.vault_ids, e.tag_ids) ORDER BY e.entry_id) FROM public.library_entries(false) AS e')
  AND pg_temp.as_json('alex_chen', 'SELECT to_jsonb(bool_and(e.paper IS NULL)) FROM public.library_entries(false) AS e') = 'true'::jsonb
  AND pg_temp.as_json('alex_chen', 'SELECT to_jsonb(bool_and(e.paper IS NOT NULL)) FROM public.library_entries() AS e') = 'true'::jsonb);
SELECT pg_temp.expect('select all with no search or filter lists every entry',
  pg_temp.as_json('alex_chen', 'SELECT to_jsonb(cardinality(public.library_paper_ids()))')
  = pg_temp.as_json('alex_chen', 'SELECT to_jsonb(count(*)) FROM public.library_entries(false)'));

-- A shared vault's papers: the reader can't see alex's library papers, so a copy stands in.
SELECT pg_temp.expect('in a shared vault, the reader''s newest copy stands in, filled from the others',
  (SELECT e->>'id' = pg_temp.fx('sara_copy')::text AND NOT (e->>'is_library_record')::boolean
     AND e->'authors' = '["Zed Zimmer"]'::jsonb AND (e->>'year')::int = 2019
   FROM pg_temp.entry(pg_temp.page('sara_kessler', 'V'), 'Alpha (sara''s copy)') AS e));
SELECT pg_temp.expect('the stand-in has both copies, in both vaults',
  (SELECT jsonb_array_length(pg->'copies'->(pg_temp.fx('sara_copy')::text)) = 2
     AND jsonb_array_length(pg->'vaults'->(pg_temp.fx('sara_copy')::text)) = 2
     AND (pg->>'total')::int = 3
   FROM pg_temp.page('sara_kessler', 'V') AS pg));

-- Counts per set of rules (smart collections): the same rules, over the same entries.
SELECT pg_temp.expect('library_filter_counts counts each set of rules, in order, as list_library_papers totals them, and those any set matches',
  (SELECT counts->'counts' = jsonb_build_array(
      (pg_temp.page('alex_chen', 'V')->>'total')::int,
      (pg_temp.page('alex_chen', 'W')->>'total')::int,
      1,
      0)
     AND (counts->>'any')::int = (pg_temp.page('alex_chen', 'V')->>'total')::int
   FROM (SELECT pg_temp.as_json('alex_chen', format('SELECT public.library_filter_counts(%L::jsonb)', jsonb_build_array(
       pg_temp.in_vaults('V')::jsonb,
       pg_temp.in_vaults('W')::jsonb,
       pg_temp.in_vaults('V')::jsonb || jsonb_build_array(jsonb_build_object('field', 'tags', 'operator', 'contains', 'value', pg_temp.fx('layout'))),
       pg_temp.in_vaults('V')::jsonb || jsonb_build_array(jsonb_build_object('field', 'year', 'operator', 'greater_than', 'value', '2030')))::text)) AS counts) AS c));
SELECT pg_temp.expect('a reader of a shared vault counts its stand-ins; a stranger counts nothing',
  pg_temp.as_json('sara_kessler', format('SELECT public.library_filter_counts(%L::jsonb)', jsonb_build_array(pg_temp.in_vaults('V')::jsonb)::text)) = '{"counts": [3], "any": 3}'::jsonb
  AND pg_temp.as_json('tom_becker', format('SELECT public.library_filter_counts(%L::jsonb)', jsonb_build_array(pg_temp.in_vaults('V')::jsonb)::text)) = '{"counts": [0], "any": 0}'::jsonb);
SELECT pg_temp.expect('tag counts over the rules given, or the whole library without',
  (pg_temp.as_json('alex_chen', format('SELECT public.library_tag_counts(%L::jsonb)', pg_temp.in_vaults('W')))->>(pg_temp.fx('layout')::text)) IS NULL
  AND (pg_temp.as_json('alex_chen', format('SELECT public.library_tag_counts(%L::jsonb)', pg_temp.in_vaults('V')))->>(pg_temp.fx('layout')::text))::int = 1
  AND (pg_temp.as_json('alex_chen', 'SELECT public.library_tag_counts()')->>(pg_temp.fx('layout')::text))::int = 1);
SELECT pg_temp.expect('no sets, no counts', pg_temp.as_json('alex_chen', 'SELECT public.library_filter_counts(''[]''::jsonb)') = '{"counts": [], "any": 0}'::jsonb);

-- Access.
SELECT pg_temp.expect('a stranger sees none of these papers',
  (pg_temp.page('tom_becker', 'V')->>'total')::int = 0 AND (pg_temp.page('tom_becker', 'S')->>'total')::int = 0);
DO $$
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role": "anon"}', true);
  EXECUTE 'SET LOCAL ROLE anon';
  BEGIN
    PERFORM public.list_library_papers();
    EXECUTE 'RESET ROLE';
    PERFORM pg_temp.expect('a signed-out visitor can''t list a library', false);
  EXCEPTION WHEN insufficient_privilege THEN
    EXECUTE 'RESET ROLE';
    PERFORM pg_temp.expect('a signed-out visitor can''t list a library', true);
  END;
  EXECUTE 'SET LOCAL ROLE anon';
  BEGIN
    PERFORM public.library_filter_counts('[]'::jsonb);
    EXECUTE 'RESET ROLE';
    PERFORM pg_temp.expect('a signed-out visitor can''t count a library', false);
  EXCEPTION WHEN insufficient_privilege THEN
    EXECUTE 'RESET ROLE';
    PERFORM pg_temp.expect('a signed-out visitor can''t count a library', true);
  END;
END $$;

ROLLBACK;
