-- Who can call create_user_profile() and has_vault_access()
-- (supabase/migrations/20261229000000_lock_down_profile_and_access_functions.sql), against the
-- local stack with test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- create_user_profile() returns the whole profile row, email included, so only the signed-in
-- user may call it, for themselves. has_vault_access() takes any user id, so nobody but the
-- server may call it.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 2 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
GRANT SELECT ON who TO anon, authenticated;
CREATE FUNCTION pg_temp.uid(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = n $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
-- Runs p_sql as a user, or signed out when p_user is null; returns the error's SQLSTATE, or 'ok'.
CREATE FUNCTION pg_temp.run_as(p_user text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE state text := 'ok';
BEGIN
  IF p_user IS NULL THEN
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    PERFORM set_config('request.jwt.claim.sub', '', true);
    EXECUTE 'SET LOCAL ROLE anon';
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
  END IF;
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    state := SQLSTATE;
  END;
  EXECUTE 'RESET ROLE';
  RETURN state;
END $$;
CREATE FUNCTION pg_temp.profile_call(p_user text) RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT * FROM public.create_user_profile(%L, %L, %L)', pg_temp.uid(p_user), 'x@example.test', 'x') $$;
CREATE FUNCTION pg_temp.access_call(p_user text) RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT public.has_vault_access(%L, gen_random_uuid(), %L)', pg_temp.uid(p_user), 'viewer') $$;

SELECT pg_temp.expect('signed out: create_user_profile is refused',
  pg_temp.run_as(NULL, pg_temp.profile_call('alex_chen')) = '42501');
SELECT pg_temp.expect('signed in: create_user_profile for someone else is refused',
  pg_temp.run_as('tom_becker', pg_temp.profile_call('alex_chen')) <> 'ok');
SELECT pg_temp.expect('signed in: create_user_profile for yourself still works',
  pg_temp.run_as('tom_becker', pg_temp.profile_call('tom_becker')) = 'ok');

SELECT pg_temp.expect('signed out: has_vault_access is refused',
  pg_temp.run_as(NULL, pg_temp.access_call('alex_chen')) = '42501');
SELECT pg_temp.expect('signed in: has_vault_access is refused',
  pg_temp.run_as('tom_becker', pg_temp.access_call('alex_chen')) = '42501');

-- Sign-up makes the profile through handle_new_user(), which calls create_user_profile(). The
-- auth server inserts with no request claims, so clear the ones the checks above left behind.
DO $$
DECLARE new_id uuid := gen_random_uuid();
BEGIN
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  INSERT INTO auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  VALUES (new_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'function-access@example.test', '{"display_name":"fa"}', now(), now());
  INSERT INTO who VALUES ('new_user', new_id);
END $$;
SELECT pg_temp.expect('sign-up still makes a profile',
  EXISTS (SELECT 1 FROM public.profiles WHERE user_id = pg_temp.uid('new_user')));

ROLLBACK;
