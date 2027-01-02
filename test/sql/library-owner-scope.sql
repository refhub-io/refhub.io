-- the_library's scope: all, mine or shared (the "owner" filter rule), against the local stack with
-- test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- "mine" is what the researchers tab counts for a person: their library papers, and vault-only
-- copies in vaults they own. "shared" is the rest of what the library lists: papers in vaults
-- shared with them. library_entries() marks each entry (is_mine); paper_filter_matches() reads it,
-- so every library function (the list, its ids, tag and filter counts) follows the scope.
--
-- alex owns vault V: two papers of alex's library and one vault-only copy. sara's vault S is shared
-- with alex and holds one of sara's papers.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'sara_kessler');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 2 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;
GRANT SELECT ON fx, who TO authenticated;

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
CREATE FUNCTION pg_temp.owner(v text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('field', 'owner', 'operator', 'equals', 'value', v) $$;
-- alex's counts: [mine, shared, all]
CREATE FUNCTION pg_temp.counts() RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.as_json('alex_chen', format('SELECT public.library_filter_counts(%L::jsonb)',
    jsonb_build_array(jsonb_build_array(pg_temp.owner('mine')), jsonb_build_array(pg_temp.owner('shared')), '[]'::jsonb))) -> 'counts' $$;
CREATE FUNCTION pg_temp.titles(p_rules jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(p->>'title', ',' ORDER BY p->>'title')
  FROM jsonb_array_elements(pg_temp.as_json('alex_chen', format('SELECT public.list_library_papers(NULL, %L::jsonb, %L, %L, NULL, 100)', p_rules, 'title', 'asc')) -> 'papers') AS p $$;
CREATE FUNCTION pg_temp.in_vault(n text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('field', 'vault', 'operator', 'contains', 'value', pg_temp.fx(n)) $$;

CREATE TEMP TABLE base AS SELECT pg_temp.counts() AS c;
GRANT SELECT ON base TO authenticated;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); sara uuid := pg_temp.uid('sara_kessler'); v uuid; s uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('scope V', alex, 'private') RETURNING id INTO v;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('scope S', sara, 'private') RETURNING id INTO s;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, shared_by, role) VALUES (s, alex, sara, 'viewer');
  PERFORM public.create_vault_publication_as(v, '{"title": "scope mine one", "authors": ["Ann"], "year": 2020}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(v, '{"title": "scope mine two", "authors": ["Ann"], "year": 2021}'::jsonb, '{}', alex);
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, authors, created_by) VALUES (v, NULL, 'scope mine vault-only', '{}', alex);
  PERFORM public.create_vault_publication_as(s, '{"title": "scope shared sara", "authors": ["Sam"], "year": 2022}'::jsonb, '{}', sara);
  INSERT INTO fx VALUES ('V', v), ('S', s);
END $$;

SELECT pg_temp.expect('mine lists alex''s own papers: library ones and the vault-only copy',
  pg_temp.titles(jsonb_build_array(pg_temp.owner('mine'), pg_temp.in_vault('V'))) = 'scope mine one,scope mine two,scope mine vault-only');
SELECT pg_temp.expect('shared lists the paper in sara''s vault, and none of alex''s',
  pg_temp.titles(jsonb_build_array(pg_temp.owner('shared'), pg_temp.in_vault('S'))) = 'scope shared sara'
  AND pg_temp.titles(jsonb_build_array(pg_temp.owner('shared'), pg_temp.in_vault('V'))) IS NULL
  AND pg_temp.titles(jsonb_build_array(pg_temp.owner('mine'), pg_temp.in_vault('S'))) IS NULL);
SELECT pg_temp.expect('three of alex''s went into mine, sara''s one into shared; mine + shared = all',
  ((pg_temp.counts()->>0)::int - ((SELECT c FROM base)->>0)::int) = 3
  AND ((pg_temp.counts()->>1)::int - ((SELECT c FROM base)->>1)::int) = 1
  AND (pg_temp.counts()->>0)::int + (pg_temp.counts()->>1)::int = (pg_temp.counts()->>2)::int);
SELECT pg_temp.expect('mine is what the researchers tab counts for alex',
  (pg_temp.counts()->>0)::int = (SELECT publication_count FROM public.get_researcher_stats(ARRAY[pg_temp.uid('alex_chen')]))::int);
SELECT pg_temp.expect('each listed paper says whether it is yours (is_mine)',
  (SELECT bool_and((p->>'is_mine')::boolean = (p->>'title' LIKE 'scope mine%'))
   FROM jsonb_array_elements(pg_temp.as_json('alex_chen', format('SELECT public.list_library_papers(%L, %L::jsonb)', 'scope', '[]')) -> 'papers') AS p));
SELECT pg_temp.expect('the ids behind select-all follow the scope',
  (SELECT count(*) FROM jsonb_array_elements(pg_temp.as_json('alex_chen', format('SELECT to_jsonb(public.library_paper_ids(%L, %L::jsonb))', 'scope', jsonb_build_array(pg_temp.owner('shared')))))) = 1);

ROLLBACK;
