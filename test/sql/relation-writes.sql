-- Who may change and delete relations, against the local stack with test/seed.sh's users. Run with
-- test/sql/run.sh. Everything rolls back.
--
-- alex owns a private vault P with papers A, B and C, shared with lin (editor) and marcus
-- (viewer); sara is a stranger. Relations R1 (A→B) and R2 (B→C) are alex's, R3 (A→C) is lin's.
-- The vault's owner and editors can change and delete any of its relations (.netlify#49); nobody
-- can while the vault is archived, and an update never changes who created a relation.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'lin_zhou', 'marcus_webb', 'sara_kessler');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 4 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;

CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); lin uuid := pg_temp.uid('lin_zhou'); p uuid; a uuid; b uuid; c uuid; r1 uuid; r2 uuid; r3 uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test P', alex, 'private') RETURNING id INTO p;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, role, shared_by)
  VALUES (p, lin, 'editor', alex), (p, pg_temp.uid('marcus_webb'), 'viewer', alex);
  INSERT INTO public.vault_publications (vault_id, title, created_by) VALUES (p, 'paper A', alex) RETURNING id INTO a;
  INSERT INTO public.vault_publications (vault_id, title, created_by) VALUES (p, 'paper B', alex) RETURNING id INTO b;
  INSERT INTO public.vault_publications (vault_id, title, created_by) VALUES (p, 'paper C', alex) RETURNING id INTO c;
  INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by) VALUES (a, b, 'related', alex) RETURNING id INTO r1;
  INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by) VALUES (b, c, 'related', alex) RETURNING id INTO r2;
  INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by) VALUES (a, c, 'related', lin) RETURNING id INTO r3;
  INSERT INTO fx VALUES ('P', p), ('R1', r1), ('R2', r2), ('R3', r3);
END $$;
GRANT SELECT ON fx, who TO authenticated, anon;

-- Runs p_sql as p_user and returns the error's SQLSTATE, or 'ok'.
CREATE FUNCTION pg_temp.as_user(p_user text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    EXECUTE 'RESET ROLE';
    RETURN SQLSTATE;
  END;
  EXECUTE 'RESET ROLE';
  RETURN 'ok';
END $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
CREATE FUNCTION pg_temp.retype(p_user text, p_rel text, p_type text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_user, format('UPDATE public.publication_relations SET relation_type = %L WHERE id = %L', p_type, pg_temp.fx(p_rel))) $$;
CREATE FUNCTION pg_temp.remove(p_user text, p_rel text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_user, format('DELETE FROM public.publication_relations WHERE id = %L', pg_temp.fx(p_rel))) $$;
CREATE FUNCTION pg_temp.state() RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ', VARIADIC ARRAY(
    SELECT n || '=' || COALESCE((SELECT relation_type::text FROM public.publication_relations WHERE id = pg_temp.fx(n)), 'gone')
    FROM unnest(ARRAY['R1', 'R2', 'R3']) AS n)) $$;

-- A stranger and a viewer.
SELECT pg_temp.retype('sara_kessler', 'R1', 'cites'), pg_temp.remove('sara_kessler', 'R2');
SELECT pg_temp.retype('marcus_webb', 'R1', 'cites'), pg_temp.remove('marcus_webb', 'R2');
SELECT pg_temp.expect('a stranger and a viewer can''t change or delete relations',
  pg_temp.state() = 'R1=related R2=related R3=related');

-- An editor, on relations the owner made.
SELECT pg_temp.expect('an editor can change the type of a relation the owner made',
  pg_temp.retype('lin_zhou', 'R1', 'cites') = 'ok' AND pg_temp.state() = 'R1=cites R2=related R3=related');
SELECT pg_temp.expect('... and delete one', pg_temp.remove('lin_zhou', 'R2') = 'ok' AND pg_temp.state() = 'R1=cites R2=gone R3=related');

-- The owner, on a relation the editor made.
SELECT pg_temp.expect('the owner can change the type of a relation an editor made',
  pg_temp.retype('alex_chen', 'R3', 'extends') = 'ok' AND pg_temp.state() = 'R1=cites R2=gone R3=extends');

-- Authorship.
SELECT pg_temp.as_user('lin_zhou', format('UPDATE public.publication_relations SET created_by = %L WHERE id = %L', pg_temp.uid('lin_zhou'), pg_temp.fx('R1')));
SELECT pg_temp.expect('an update never changes who created a relation',
  (SELECT created_by FROM public.publication_relations WHERE id = pg_temp.fx('R1')) = pg_temp.uid('alex_chen'));

-- An archived vault.
UPDATE public.vaults SET archived_at = now() WHERE id = pg_temp.fx('P');
SELECT pg_temp.retype('lin_zhou', 'R1', 'reviews'), pg_temp.remove('lin_zhou', 'R1'), pg_temp.retype('alex_chen', 'R3', 'reviews');
SELECT pg_temp.expect('nobody but a relation''s creator can change or delete it in an archived vault',
  pg_temp.state() = 'R1=cites R2=gone R3=extends');

ROLLBACK;
