-- A key limited to some vaults is revoked when the last of them is deleted
-- (supabase/migrations/20270105000000_revoke_key_without_vaults.sql), against the local stack with
-- test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- A key's vault limits are rows in api_key_vaults, deleted with their vault. The API read a key
-- with no rows as unlimited, so deleting a limited key's last vault (or, for a shared vault, its
-- owner deleting it) turned the key into one that reaches every vault. Now the key is revoked.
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
CREATE FUNCTION pg_temp.vault(p_owner text, p_name text) RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO public.vaults (name, user_id, visibility) VALUES (p_name, pg_temp.uid(p_owner), 'private') RETURNING id $$;
-- A key of alex's, limited to these vaults (none: unlimited).
CREATE FUNCTION pg_temp.key(p_prefix text, p_vaults uuid[]) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE k uuid;
BEGIN
  INSERT INTO public.api_keys (owner_user_id, label, key_prefix, key_hash, scopes)
    VALUES (pg_temp.uid('alex_chen'), 'test ' || p_prefix, p_prefix, 'hash-' || p_prefix, ARRAY['vaults:read']) RETURNING id INTO k;
  INSERT INTO public.api_key_vaults (api_key_id, vault_id) SELECT k, v FROM unnest(p_vaults) AS v;
  RETURN k;
END $$;
CREATE FUNCTION pg_temp.revoked(k uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT revoked_at IS NOT NULL FROM public.api_keys WHERE id = k $$;

DO $$
DECLARE v uuid := pg_temp.vault('alex_chen', 'limit V'); w uuid := pg_temp.vault('alex_chen', 'limit W');
  x uuid := pg_temp.vault('alex_chen', 'limit X'); s uuid := pg_temp.vault('sara_kessler', 'limit S');
  only_v uuid; v_and_w uuid; shared uuid; unlimited uuid; earlier uuid; gone uuid; old timestamptz;
BEGIN
  only_v := pg_temp.key('rhk_lim_v', ARRAY[v]);
  v_and_w := pg_temp.key('rhk_lim_vw', ARRAY[v, w]);
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, shared_by, role) VALUES (s, pg_temp.uid('alex_chen'), pg_temp.uid('sara_kessler'), 'viewer');
  shared := pg_temp.key('rhk_lim_s', ARRAY[s]);
  unlimited := pg_temp.key('rhk_unlim', ARRAY[]::uuid[]);
  earlier := pg_temp.key('rhk_lim_x', ARRAY[x]);
  UPDATE public.api_keys SET revoked_at = now() - interval '1 day' WHERE id = earlier RETURNING revoked_at INTO old;

  DELETE FROM public.vaults WHERE id = v;
  PERFORM pg_temp.expect('deleting the only vault of a limited key revokes it', pg_temp.revoked(only_v));
  PERFORM pg_temp.expect('a key with another vault left stays, limited to that vault',
    NOT pg_temp.revoked(v_and_w) AND (SELECT array_agg(vault_id) FROM public.api_key_vaults WHERE api_key_id = v_and_w) = ARRAY[w]);
  PERFORM pg_temp.expect('an unlimited key is untouched by vaults going', NOT pg_temp.revoked(unlimited));

  DELETE FROM public.vaults WHERE id = w;
  PERFORM pg_temp.expect('deleting its last vault revokes it', pg_temp.revoked(v_and_w));

  DELETE FROM public.vaults WHERE id = s;
  PERFORM pg_temp.expect('the owner deleting a shared vault revokes keys limited to it', pg_temp.revoked(shared));

  DELETE FROM public.vaults WHERE id = x;
  PERFORM pg_temp.expect('a key revoked before keeps its revocation time', (SELECT revoked_at FROM public.api_keys WHERE id = earlier) = old);

  gone := pg_temp.key('rhk_lim_del', ARRAY[pg_temp.vault('alex_chen', 'limit D')]);
  DELETE FROM public.api_keys WHERE id = gone;
  PERFORM pg_temp.expect('deleting a limited key itself still works', NOT EXISTS (SELECT 1 FROM public.api_keys WHERE id = gone));
END $$;

-- Nobody calls the trigger function directly.
SELECT pg_temp.expect('the trigger function is not callable by users',
  NOT has_function_privilege('authenticated', 'public.revoke_api_key_without_vaults()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.revoke_api_key_without_vaults()', 'EXECUTE'));

ROLLBACK;
