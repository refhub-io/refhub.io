-- Who may let bibbi read a shared vault (refhub-io/refhub.io#447): vaults.bibbi_allowed, from
-- supabase/migrations/20261226000000_bibbi_shared_vaults.sql. Only the owner switches it (vault
-- updates are owner-only under "Users can manage own vaults"); members can see it. Against the local
-- stack with test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex owns R, private, with lin as editor and sara as viewer.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id, u.email FROM public.profiles AS p JOIN auth.users AS u ON u.id = p.user_id
WHERE p.username IN ('alex_chen', 'lin_zhou', 'sara_kessler');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 3 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
GRANT SELECT ON fx, who TO authenticated, anon;
CREATE FUNCTION pg_temp.uid(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = n $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); r uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('bibbi shared R', alex, 'private') RETURNING id INTO r;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, shared_with_email, shared_by, role) VALUES
    (r, pg_temp.uid('lin_zhou'), 'lin.zhou@refhub.dev', alex, 'editor'),
    (r, pg_temp.uid('sara_kessler'), 'sara.kessler@refhub.dev', alex, 'viewer');
  INSERT INTO fx VALUES ('R', r);
END $$;

-- Runs p_sql as a user (NULL: signed out) and returns its integer answer, or -1 if refused.
CREATE FUNCTION pg_temp.as_user(p_user text, p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE result integer;
BEGIN
  PERFORM set_config('request.jwt.claims', CASE WHEN p_user IS NULL THEN '{"role":"anon"}'
    ELSE json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated', 'email', (SELECT email FROM who WHERE username = p_user))::text END, true);
  PERFORM set_config('request.jwt.claim.sub', COALESCE(pg_temp.uid(p_user)::text, ''), true);
  EXECUTE CASE WHEN p_user IS NULL THEN 'SET LOCAL ROLE anon' ELSE 'SET LOCAL ROLE authenticated' END;
  BEGIN
    EXECUTE p_sql INTO result;
  EXCEPTION WHEN insufficient_privilege THEN
    result := -1;
  END;
  EXECUTE 'RESET ROLE';
  RETURN result;
END $$;
-- How many rows a user's attempt to switch bibbi on (or off) changed.
CREATE FUNCTION pg_temp.switches(p_user text, p_on boolean) RETURNS integer LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_user, format(
    'WITH u AS (UPDATE public.vaults SET bibbi_allowed = %L WHERE id = %L RETURNING 1) SELECT count(*) FROM u', p_on, pg_temp.fx('R'))) $$;
-- What a user reads of the switch: 1 on, 0 off, NULL if they can't see the vault.
CREATE FUNCTION pg_temp.reads_switch(p_user text) RETURNS integer LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_user, format('SELECT bibbi_allowed::int FROM public.vaults WHERE id = %L', pg_temp.fx('R'))) $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;

SELECT pg_temp.expect('a vault starts with bibbi off for its members',
  (SELECT NOT bibbi_allowed FROM public.vaults WHERE id = pg_temp.fx('R')));
SELECT pg_temp.expect('an editor can''t switch bibbi on', pg_temp.switches('lin_zhou', true) = 0);
SELECT pg_temp.expect('a viewer can''t switch bibbi on', pg_temp.switches('sara_kessler', true) = 0);
SELECT pg_temp.expect('the owner switches bibbi on', pg_temp.switches('alex_chen', true) = 1);
SELECT pg_temp.expect('members see that bibbi is on',
  pg_temp.reads_switch('lin_zhou') = 1 AND pg_temp.reads_switch('sara_kessler') = 1);
SELECT pg_temp.expect('an editor can''t switch it off again either', pg_temp.switches('lin_zhou', false) = 0);
SELECT pg_temp.expect('signed out: the private vault and its switch stay hidden', pg_temp.reads_switch(NULL) IS NULL);
SELECT pg_temp.expect('the owner switches bibbi off', pg_temp.switches('alex_chen', false) = 1 AND pg_temp.reads_switch('lin_zhou') = 0);

ROLLBACK;
