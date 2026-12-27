-- Chat apps' OAuth tokens can't reach the data directly (supabase/migrations/20270108000001_oauth_app_tokens_blocked.sql):
-- they work only through refhub's API, which maps them to the key the user approved. A Supabase OAuth
-- access token is a user JWT plus client_id; without this, the app could call PostgREST, Storage or
-- Realtime with it and skip the scopes and vaults chosen on the consent page. Rolls back.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.user_id FROM public.profiles AS p WHERE p.username = 'alex_chen';
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 1 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
GRANT SELECT ON who TO PUBLIC;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
-- Runs p_sql as p_role with these JWT claims: 'ok' or the error's SQLSTATE.
CREATE FUNCTION pg_temp.as_role(p_role text, p_claims jsonb, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', p_claims::text, true);
  PERFORM set_config('request.jwt.claim.sub', coalesce(p_claims ->> 'sub', ''), true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    EXECUTE 'RESET ROLE';
    RETURN SQLSTATE;
  END;
  EXECUTE 'RESET ROLE';
  RETURN 'ok';
END $$;
CREATE TEMP TABLE claims AS SELECT
  jsonb_build_object('sub', (SELECT user_id FROM who), 'role', 'authenticated', 'aud', 'authenticated') AS web,
  jsonb_build_object('sub', (SELECT user_id FROM who), 'role', 'authenticated', 'aud', 'authenticated', 'client_id', 'chat-app') AS app;
GRANT SELECT ON claims TO PUBLIC;

-- The access token hook: an app's token gets the role with no access; a web sign-in is untouched.
SELECT pg_temp.expect('the hook gives an app token the no-access role',
  public.custom_access_token_hook(jsonb_build_object('user_id', (SELECT user_id FROM who), 'claims', (SELECT app FROM claims))) -> 'claims' ->> 'role' = 'oauth_app');
SELECT pg_temp.expect('the hook leaves a web sign-in token as it is',
  public.custom_access_token_hook(jsonb_build_object('user_id', (SELECT user_id FROM who), 'claims', (SELECT web FROM claims))) -> 'claims' = (SELECT web FROM claims));
SELECT pg_temp.expect('only Supabase Auth runs the hook',
  has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'execute')
  AND NOT has_function_privilege('authenticated', 'public.custom_access_token_hook(jsonb)', 'execute')
  AND NOT has_function_privilege('anon', 'public.custom_access_token_hook(jsonb)', 'execute'));

-- The no-access role.
SELECT pg_temp.expect('an app token''s role reads no vaults, papers or files',
  pg_temp.as_role('oauth_app', (SELECT app FROM claims), 'SELECT count(*) FROM public.vaults') = '42501'
  AND pg_temp.as_role('oauth_app', (SELECT app FROM claims), 'SELECT count(*) FROM public.vault_publications') = '42501'
  AND pg_temp.as_role('oauth_app', (SELECT app FROM claims), 'SELECT count(*) FROM storage.objects') = '42501');
SELECT pg_temp.expect('PostgREST can switch to it (so requests are refused, not failing oddly)',
  pg_has_role('authenticator', 'oauth_app', 'member'));

-- The request check, run by PostgREST before every request.
SELECT pg_temp.expect('the request check refuses an app token, even as authenticated',
  pg_temp.as_role('authenticated', (SELECT app FROM claims), 'SELECT public.reject_oauth_app_requests()') = '42501');
SELECT pg_temp.expect('the request check lets a web sign-in through',
  pg_temp.as_role('authenticated', (SELECT web FROM claims), 'SELECT public.reject_oauth_app_requests()') = 'ok');
SELECT pg_temp.expect('PostgREST runs it before every request',
  EXISTS (SELECT 1 FROM pg_roles AS r, unnest(r.rolconfig) AS c WHERE r.rolname = 'authenticator' AND c = 'pgrst.db_pre_request=public.reject_oauth_app_requests'));
-- Storage doesn't run PostgREST's check: its own rule refuses an app token even if the hook is off.
SELECT pg_temp.expect('storage has a restrictive rule refusing app tokens (covers the hook being off)',
  EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND permissive = 'RESTRICTIVE'
    AND policyname = 'connected apps only through refhub''s API' AND qual LIKE '%client_id%' AND with_check LIKE '%client_id%'));
-- Realtime applies each table's own rules: every published table, and the broadcast channel, refuse
-- an app token (for the case where the hook is off). A table added to the publication later fails here.
SELECT pg_temp.expect('every table with live updates, and the live channel, refuse app tokens',
  NOT EXISTS (
    SELECT 1 FROM pg_publication_tables AS t
    WHERE t.pubname = 'supabase_realtime'
      AND NOT EXISTS (SELECT 1 FROM pg_policies AS p WHERE p.schemaname = t.schemaname AND p.tablename = t.tablename
                        AND p.permissive = 'RESTRICTIVE' AND p.policyname = 'connected apps only through refhub''s API'))
  AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'realtime' AND tablename = 'messages' AND permissive = 'RESTRICTIVE' AND policyname = 'connected apps only through refhub''s API'));
SELECT pg_temp.expect('with those rules, an app token as authenticated reads no rows; a web token still does',
  (SELECT r FROM (SELECT pg_temp.as_role('authenticated', (SELECT app FROM claims), 'DO $x$ BEGIN IF (SELECT count(*) FROM public.vaults) <> 0 THEN RAISE EXCEPTION ''app saw rows'' USING ERRCODE = ''P0001''; END IF; END $x$') AS r) AS x) = 'ok'
  AND (SELECT r FROM (SELECT pg_temp.as_role('authenticated', (SELECT web FROM claims), 'DO $x$ BEGIN IF (SELECT count(*) FROM public.vaults) = 0 THEN RAISE EXCEPTION ''web saw none'' USING ERRCODE = ''P0001''; END IF; END $x$') AS r) AS x) = 'ok');
ROLLBACK;
