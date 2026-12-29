-- Adding a paper found by cascading citation expansion with its citation links, in one call:
-- add_vault_paper_with_citations() (supabase/migrations/…_add_vault_paper_with_citations.sql),
-- against the local stack with test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex's vault A holds x and y; vault C holds elsewhere. tom is a viewer of A.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 2 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;
CREATE FUNCTION pg_temp.copy(p_vault uuid, p_title text, p_user uuid) RETURNS uuid LANGUAGE sql AS $$
  SELECT ((public.create_vault_publication_as(p_vault, jsonb_build_object('title', p_title, 'authors', '["Ann"]'::jsonb, 'year', 2020), '{}', p_user)) -> 'publication' ->> 'id')::uuid $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); tom uuid := pg_temp.uid('tom_becker'); a uuid; c uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('cascade A', alex, 'protected') RETURNING id INTO a;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('cascade C', alex, 'private') RETURNING id INTO c;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, shared_by, role) VALUES (a, tom, alex, 'viewer');
  INSERT INTO fx VALUES ('A', a), ('x', pg_temp.copy(a, 'Seed X', alex)), ('y', pg_temp.copy(a, 'Seed Y', alex)), ('elsewhere', pg_temp.copy(c, 'Elsewhere', alex));
END $$;
GRANT SELECT ON fx, who TO authenticated;

CREATE FUNCTION pg_temp.as_user(p_user text, p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE result jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    EXECUTE p_sql INTO result;
  EXCEPTION WHEN OTHERS THEN
    result := jsonb_build_object('error', SQLERRM);
  END;
  EXECUTE 'RESET ROLE';
  RETURN result;
END $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
CREATE TEMP TABLE lastres (r jsonb);
GRANT ALL ON lastres TO authenticated;
CREATE FUNCTION pg_temp.add(p_user text, p_title text, p_cites uuid[], p_cited_by uuid[]) RETURNS void LANGUAGE sql AS $$
  DELETE FROM lastres;
  INSERT INTO lastres SELECT pg_temp.as_user(p_user, format(
    'SELECT public.add_vault_paper_with_citations(%L::uuid, %L::jsonb, %L::uuid[], %L::uuid[])',
    pg_temp.fx('A'), jsonb_build_object('title', p_title, 'authors', '["Bo"]'::jsonb, 'year', 2021, 'doi', '10.9/' || lower(p_title)), p_cites, p_cited_by)) $$;
CREATE FUNCTION pg_temp.last() RETURNS jsonb LANGUAGE sql AS $$ SELECT r FROM lastres $$;
CREATE FUNCTION pg_temp.new_id() RETURNS uuid LANGUAGE sql AS $$ SELECT (pg_temp.last() -> 'publication' ->> 'id')::uuid $$;
CREATE FUNCTION pg_temp.papers_in_a() RETURNS bigint LANGUAGE sql AS $$ SELECT count(*) FROM public.vault_publications WHERE vault_id = pg_temp.fx('A') $$;

-- The owner adds a found paper that cites x and is cited by y: one paper, two links, right way round.
SELECT pg_temp.add('alex_chen', 'Found', ARRAY[pg_temp.fx('x')], ARRAY[pg_temp.fx('y')]);
SELECT pg_temp.expect('the owner adds a paper with its citations: ' || COALESCE(pg_temp.last() ->> 'error', 'ok'), NOT (pg_temp.last() ? 'error'));
SELECT pg_temp.expect('the paper is in the vault', EXISTS (SELECT 1 FROM public.vault_publications WHERE id = pg_temp.new_id() AND vault_id = pg_temp.fx('A')));
SELECT pg_temp.expect('it cites x', EXISTS (SELECT 1 FROM public.publication_relations WHERE publication_id = pg_temp.new_id() AND related_publication_id = pg_temp.fx('x') AND relation_type = 'cites'));
SELECT pg_temp.expect('y cites it', EXISTS (SELECT 1 FROM public.publication_relations WHERE publication_id = pg_temp.fx('y') AND related_publication_id = pg_temp.new_id() AND relation_type = 'cites'));
SELECT pg_temp.expect('the answer counts its links', (pg_temp.last() ->> 'relations_added')::int = 2);

-- No links is fine: a paper found as "similar".
SELECT pg_temp.add('alex_chen', 'Similar', '{}', '{}');
SELECT pg_temp.expect('a paper with no links is added: ' || COALESCE(pg_temp.last() ->> 'error', 'ok'), NOT (pg_temp.last() ? 'error') AND (pg_temp.last() ->> 'relations_added')::int = 0);

-- A link to a paper in another vault: refused, and nothing is created.
CREATE TEMP TABLE before_count AS SELECT pg_temp.papers_in_a() AS n;
SELECT pg_temp.add('alex_chen', 'Stray', ARRAY[pg_temp.fx('elsewhere')], '{}');
SELECT pg_temp.expect('a link to another vault''s paper is refused', pg_temp.last() ? 'error');
SELECT pg_temp.expect('and nothing is created', pg_temp.papers_in_a() = (SELECT n FROM before_count));

-- A viewer can't add.
SELECT pg_temp.add('tom_becker', 'Viewer', ARRAY[pg_temp.fx('x')], '{}');
SELECT pg_temp.expect('a viewer can''t add', pg_temp.last() ? 'error' AND pg_temp.papers_in_a() = (SELECT n FROM before_count));

ROLLBACK;
