-- user_provider_keys (.netlify#31) is the API's alone: no user, signed in or not, can read or
-- write a row, not even their own. Run with test/sql/run.sh. Everything rolls back.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT user_id FROM public.profiles WHERE username = 'alex_chen';
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 1 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
SELECT user_id AS alex FROM who \gset

CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;

-- As the API (service role): a key row for alex
INSERT INTO public.user_provider_keys (user_id, provider, encrypted_key, key_hint)
VALUES (:'alex', 'semantic_scholar', 'ciphertext', 'abcd');
SELECT pg_temp.expect('the API can store a key', (SELECT count(*) FROM public.user_provider_keys WHERE user_id = :'alex') = 1);

SELECT pg_temp.expect('only the two providers are accepted',
  NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.user_provider_keys'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) LIKE '%provider%' AND pg_get_constraintdef(oid) NOT LIKE '%semantic_scholar%openalex%'));
SAVEPOINT bad_provider;
DO $$ BEGIN
  INSERT INTO public.user_provider_keys (user_id, provider, encrypted_key, key_hint)
  SELECT user_id, 'google', 'x', 'x' FROM who;
  RAISE EXCEPTION 'FAIL: an unknown provider was accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - an unknown provider is refused';
END $$;
ROLLBACK TO bad_provider;

SELECT pg_temp.expect('RLS is on', (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.user_provider_keys'::regclass));
SELECT pg_temp.expect('no policy lets anyone in', NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'user_provider_keys'));

-- As alex himself, signed in
SELECT set_config('request.jwt.claim.sub', :'alex', true);
SELECT set_config('request.jwt.claims', json_build_object('sub', :'alex', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM 1 FROM public.user_provider_keys;
  RAISE EXCEPTION 'FAIL: a signed-in user could select from the table';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok - a signed-in user can''t read even their own key';
END $$;
DO $$ BEGIN
  INSERT INTO public.user_provider_keys (user_id, provider, encrypted_key, key_hint) VALUES (auth.uid(), 'openalex', 'x', 'x');
  RAISE EXCEPTION 'FAIL: a signed-in user could insert';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok - a signed-in user can''t store a key directly';
END $$;
RESET ROLE;

SET LOCAL ROLE anon;
DO $$ BEGIN
  PERFORM 1 FROM public.user_provider_keys;
  RAISE EXCEPTION 'FAIL: anon could select from the table';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok - signed out, nothing is readable';
END $$;
RESET ROLE;

-- Deleting the account deletes its keys
SELECT pg_temp.expect('keys go with the account (ON DELETE CASCADE)',
  (SELECT confdeltype FROM pg_constraint WHERE conrelid = 'public.user_provider_keys'::regclass AND contype = 'f') = 'c');

ROLLBACK;
