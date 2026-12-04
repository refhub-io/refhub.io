-- Every API key includes vaults:read, against the local stack with test/seed.sh's users. Run with
-- test/sql/run.sh. Everything rolls back.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT user_id FROM public.profiles WHERE username = 'alex_chen';
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 1 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;

CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
-- Runs p_sql and returns the error's SQLSTATE, or 'ok'.
CREATE FUNCTION pg_temp.try(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN
  RETURN SQLSTATE;
END $$;
CREATE FUNCTION pg_temp.key_sql(p_prefix text, p_scopes text[]) RETURNS text LANGUAGE sql AS $$
  SELECT format('INSERT INTO public.api_keys (owner_user_id, label, key_prefix, key_hash, scopes) VALUES (%L, %L, %L, %L, %L)',
    (SELECT user_id FROM who), 'test ' || p_prefix, p_prefix, 'hash-' || p_prefix, p_scopes) $$;

SELECT pg_temp.expect('a key without vaults:read is refused',
  pg_temp.try(pg_temp.key_sql('rhk_test_write', ARRAY['vaults:write'])) = '23514'
  AND pg_temp.try(pg_temp.key_sql('rhk_test_export', ARRAY['vaults:export', 'vaults:admin'])) = '23514');
SELECT pg_temp.expect('a key whose scopes have a NULL element and no vaults:read is refused too',
  pg_temp.try(pg_temp.key_sql('rhk_test_null', ARRAY['vaults:write', NULL])) = '23514');
SELECT pg_temp.expect('a key with vaults:read is stored',
  pg_temp.try(pg_temp.key_sql('rhk_test_read', ARRAY['vaults:read'])) = 'ok'
  AND pg_temp.try(pg_temp.key_sql('rhk_test_readwrite', ARRAY['vaults:write', 'vaults:read'])) = 'ok');
SELECT pg_temp.expect('vaults:read can''t be taken off an existing key',
  pg_temp.try($q$UPDATE public.api_keys SET scopes = ARRAY['vaults:write'] WHERE key_prefix = 'rhk_test_readwrite'$q$) = '23514');

ROLLBACK;
