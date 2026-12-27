-- An approved chat app's key (supabase/migrations/20270108000000_api_keys_oauth_client.sql): an
-- api_keys row with the app's OAuth client_id. One active key per user per app; revoked ones don't
-- count. Against the local stack with test/seed.sh's users; run with test/sql/run.sh. Rolls back.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p WHERE p.username IN ('alex_chen', 'sara_kessler');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 2 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE FUNCTION pg_temp.uid(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = n $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
-- A key for this user and app; 'ok', or the error's SQLSTATE.
CREATE FUNCTION pg_temp.app_key(p_user text, p_prefix text, p_client text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.api_keys (owner_user_id, label, key_prefix, key_hash, scopes, oauth_client_id)
    VALUES (pg_temp.uid(p_user), 'app ' || p_prefix, p_prefix, 'hash-' || p_prefix, ARRAY['vaults:read'], p_client);
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE;
END $$;

SELECT pg_temp.expect('an ordinary key has no app (the column is optional)',
  (SELECT is_nullable = 'YES' FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'api_keys' AND column_name = 'oauth_client_id'));
SELECT pg_temp.expect('alex approves an app: one active key for it', pg_temp.app_key('alex_chen', 'rhk_app1', 'client-a') = 'ok');
SELECT pg_temp.expect('a second active key for the same user and app is refused', pg_temp.app_key('alex_chen', 'rhk_app2', 'client-a') = '23505');
UPDATE public.api_keys SET revoked_at = now() WHERE key_prefix = 'rhk_app1';
SELECT pg_temp.expect('once the old one is revoked, a new active key for that app is fine', pg_temp.app_key('alex_chen', 'rhk_app3', 'client-a') = 'ok');
SELECT pg_temp.expect('another user approving the same app is fine', pg_temp.app_key('sara_kessler', 'rhk_app4', 'client-a') = 'ok');
SELECT pg_temp.expect('the same user approving another app is fine', pg_temp.app_key('alex_chen', 'rhk_app5', 'client-b') = 'ok');
SELECT pg_temp.expect('ordinary keys (no app) are never limited to one', pg_temp.app_key('alex_chen', 'rhk_k1', NULL) = 'ok' AND pg_temp.app_key('alex_chen', 'rhk_k2', NULL) = 'ok');
-- RLS: keys are the API's alone (service role); a signed-in user reads none directly, app keys included.
SELECT set_config('request.jwt.claim.sub', pg_temp.uid('sara_kessler')::text, true);
SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('sara_kessler'), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE seen AS SELECT count(*) AS n, count(*) FILTER (WHERE owner_user_id <> pg_temp.uid('sara_kessler')) AS others FROM public.api_keys;
RESET ROLE;
SELECT pg_temp.expect('a signed-in user reads no keys directly, app keys included (only the API manages them)', (SELECT n = 0 FROM seen));
ROLLBACK;
