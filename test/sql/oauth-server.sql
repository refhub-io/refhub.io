-- refhub's own OAuth server for chat apps (supabase/migrations/20270108000001_oauth_server.sql): apps
-- that registered, and sign-ins in progress. Both are the API's alone (service role). Rolls back.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.user_id FROM public.profiles AS p WHERE p.username = 'alex_chen';
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 1 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
CREATE FUNCTION pg_temp.try(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN EXECUTE p_sql; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
CREATE FUNCTION pg_temp.as_role(p_role text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', (SELECT user_id FROM who), 'role', p_role)::text, true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
  r := pg_temp.try(p_sql);
  EXECUTE 'RESET ROLE';
  RETURN r;
END $$;

SELECT pg_temp.expect('an app registers with a name and its exact redirect addresses',
  pg_temp.try($q$INSERT INTO public.oauth_clients (client_id, client_name, redirect_uris) VALUES ('rhc_test', 'Claude', ARRAY['https://claude.ai/api/mcp/auth_callback'])$q$) = 'ok');
SELECT pg_temp.expect('an app needs at least one redirect address, and at most 10',
  pg_temp.try($q$INSERT INTO public.oauth_clients (client_id, client_name, redirect_uris) VALUES ('rhc_none', 'x', '{}')$q$) = '23514'
  AND pg_temp.try($q$INSERT INTO public.oauth_clients (client_id, client_name, redirect_uris) VALUES ('rhc_many', 'x', array_fill('https://a.b/c'::text, ARRAY[11]))$q$) = '23514');
SELECT pg_temp.try($q$INSERT INTO public.oauth_requests (client_id, redirect_uri, code_challenge, state) VALUES ('rhc_test', 'https://claude.ai/api/mcp/auth_callback', 'challenge', 's1')$q$);
SELECT pg_temp.expect('a sign-in starts pending, for 10 minutes, bound to its PKCE challenge',
  (SELECT status = 'pending' AND code_challenge = 'challenge' AND expires_at BETWEEN now() + interval '9 minutes' AND now() + interval '11 minutes' FROM public.oauth_requests WHERE state = 's1'));
SELECT pg_temp.expect('only known statuses',
  pg_temp.try($q$UPDATE public.oauth_requests SET status = 'whatever' WHERE state = 's1'$q$) = '23514');
SELECT pg_temp.expect('a code can be issued only once (its hash is unique)',
  pg_temp.try($q$UPDATE public.oauth_requests SET status = 'approved', user_id = (SELECT user_id FROM who), scopes = ARRAY['vaults:read'], code_hash = 'h1' WHERE state = 's1'$q$) = 'ok'
  AND pg_temp.try($q$INSERT INTO public.oauth_requests (client_id, redirect_uri, code_challenge, code_hash) VALUES ('rhc_test', 'https://claude.ai/api/mcp/auth_callback', 'c2', 'h1')$q$) = '23505');
SELECT pg_temp.expect('signed-in users and visitors can read neither table (the API only)',
  pg_temp.as_role('authenticated', 'SELECT 1 FROM public.oauth_clients LIMIT 1') = '42501'
  AND pg_temp.as_role('authenticated', 'SELECT 1 FROM public.oauth_requests LIMIT 1') = '42501'
  AND pg_temp.as_role('anon', 'SELECT 1 FROM public.oauth_clients LIMIT 1') = '42501');
SELECT pg_temp.expect('row-level security is on for both',
  (SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.oauth_clients'::regclass, 'public.oauth_requests'::regclass)));
DELETE FROM public.oauth_clients WHERE client_id = 'rhc_test';
SELECT pg_temp.expect('removing an app removes its sign-ins', NOT EXISTS (SELECT 1 FROM public.oauth_requests WHERE client_id = 'rhc_test'));
ROLLBACK;
