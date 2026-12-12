-- Removing someone's share clears their approved access request, so they can ask again
-- (supabase/migrations/20261221000000_revoked_share_clears_request.sql), against the local stack
-- with test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex owns a protected vault P. tom asks for access, alex approves (a share, then the request
-- marked approved, as VaultDialog does), then removes tom's share. sara has a share of her own.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'tom_becker', 'sara_kessler');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 3 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
GRANT SELECT ON fx, who TO authenticated;
CREATE FUNCTION pg_temp.uid(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = n $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
-- Runs p_sql as a user; returns the error's SQLSTATE, or 'ok'.
CREATE FUNCTION pg_temp.as_user(p_user text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE state text := 'ok';
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    state := SQLSTATE;
  END;
  EXECUTE 'RESET ROLE';
  RETURN state;
END $$;
CREATE FUNCTION pg_temp.request_status(p_user text) RETURNS text LANGUAGE sql AS $$
  SELECT status FROM public.vault_access_requests WHERE vault_id = pg_temp.fx('P') AND requester_id = pg_temp.uid(p_user) $$;

DO $$
DECLARE p uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('revoke P', pg_temp.uid('alex_chen'), 'protected') RETURNING id INTO p;
  INSERT INTO fx VALUES ('P', p);
END $$;

SELECT pg_temp.expect('tom asks for access',
  pg_temp.as_user('tom_becker', format(
    'INSERT INTO public.vault_access_requests (vault_id, requester_id, requested_role, status) VALUES (%L, %L, %L, %L)',
    pg_temp.fx('P'), pg_temp.uid('tom_becker'), 'viewer', 'pending')) = 'ok'
  AND pg_temp.request_status('tom_becker') = 'pending');

-- Approval, as the vault settings dialog does it: a share, then the request marked approved.
SELECT pg_temp.expect('alex approves: a share and an approved request',
  pg_temp.as_user('alex_chen', format(
    'INSERT INTO public.vault_shares (vault_id, shared_with_user_id, shared_by, role) VALUES (%L, %L, %L, %L)',
    pg_temp.fx('P'), pg_temp.uid('tom_becker'), pg_temp.uid('alex_chen'), 'viewer')) = 'ok'
  AND pg_temp.as_user('alex_chen', format(
    'UPDATE public.vault_access_requests SET status = %L WHERE vault_id = %L AND requester_id = %L',
    'approved', pg_temp.fx('P'), pg_temp.uid('tom_becker'))) = 'ok'
  AND pg_temp.request_status('tom_becker') = 'approved');

-- sara: a share and an approved request of her own, which removing tom's share must not touch.
INSERT INTO public.vault_shares (vault_id, shared_with_user_id, shared_by, role)
VALUES (pg_temp.fx('P'), pg_temp.uid('sara_kessler'), pg_temp.uid('alex_chen'), 'viewer');
INSERT INTO public.vault_access_requests (vault_id, requester_id, requested_role, status)
VALUES (pg_temp.fx('P'), pg_temp.uid('sara_kessler'), 'viewer', 'approved');

SELECT pg_temp.expect('removing tom''s share clears his approved request, and only his',
  pg_temp.as_user('alex_chen', format(
    'DELETE FROM public.vault_shares WHERE vault_id = %L AND shared_with_user_id = %L', pg_temp.fx('P'), pg_temp.uid('tom_becker'))) = 'ok'
  AND pg_temp.request_status('tom_becker') IS NULL
  AND pg_temp.request_status('sara_kessler') = 'approved');

SELECT pg_temp.expect('tom can ask again',
  pg_temp.as_user('tom_becker', format(
    'INSERT INTO public.vault_access_requests (vault_id, requester_id, requested_role, status) VALUES (%L, %L, %L, %L)',
    pg_temp.fx('P'), pg_temp.uid('tom_becker'), 'viewer', 'pending')) = 'ok'
  AND pg_temp.request_status('tom_becker') = 'pending');

SELECT pg_temp.expect('a pending request stays when a share is removed',
  pg_temp.as_user('alex_chen', format(
    'DELETE FROM public.vault_shares WHERE vault_id = %L AND shared_with_user_id = %L', pg_temp.fx('P'), pg_temp.uid('sara_kessler'))) = 'ok'
  AND pg_temp.request_status('tom_becker') = 'pending');

ROLLBACK;
