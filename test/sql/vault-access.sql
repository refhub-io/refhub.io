-- What user_can_access_vault() grants, and who may record a fork, against the local stack with
-- test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex owns a public vault P, a private vault R and another vault A2. lin is an editor of P; sara is
-- a stranger. tom owns a vault F to record as a fork of P.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'lin_zhou', 'sara_kessler', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 4 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;

CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); p uuid; r uuid; a2 uuid; f uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test P', alex, 'public') RETURNING id INTO p;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test R', alex, 'private') RETURNING id INTO r;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test A2', alex, 'private') RETURNING id INTO a2;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test F', pg_temp.uid('tom_becker'), 'private') RETURNING id INTO f;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, role, shared_by) VALUES (p, pg_temp.uid('lin_zhou'), 'editor', alex);
  INSERT INTO fx VALUES ('P', p), ('R', r), ('A2', a2), ('F', f);
END $$;
GRANT SELECT ON fx, who TO authenticated;

-- auth.uid() reads request.jwt.claim.sub before the claims, so both are set.
CREATE FUNCTION pg_temp.become(p_user text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
END $$;
-- The roles p_user holds on a vault, by user_can_access_vault(): e.g. 'viewer editor'.
CREATE FUNCTION pg_temp.roles(p_user text, p_vault text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v uuid := pg_temp.fx(p_vault); out text;
BEGIN
  PERFORM pg_temp.become(p_user);
  SELECT COALESCE(string_agg(r, ' ' ORDER BY i), 'none') INTO out
  FROM unnest(ARRAY['viewer', 'editor', 'owner']) WITH ORDINALITY AS t(r, i)
  WHERE public.user_can_access_vault(v, r);
  EXECUTE 'RESET ROLE';
  RETURN out;
END $$;
-- Records a fork of p_original into p_fork as p_user; returns 'ok' or the error's SQLSTATE.
CREATE FUNCTION pg_temp.fork_as(p_user text, p_original text, p_fork text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE o uuid := pg_temp.fx(p_original); f uuid := pg_temp.fx(p_fork); u uuid := pg_temp.uid(p_user);
BEGIN
  PERFORM pg_temp.become(p_user);
  BEGIN
    INSERT INTO public.vault_forks (original_vault_id, forked_vault_id, forked_by) VALUES (o, f, u);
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

SELECT pg_temp.expect('a public vault only lets a stranger view it: ' || pg_temp.roles('sara_kessler', 'P'), pg_temp.roles('sara_kessler', 'P') = 'viewer');
SELECT pg_temp.expect('a private vault lets a stranger do nothing', pg_temp.roles('sara_kessler', 'R') = 'none');
SELECT pg_temp.expect('an editor share lets them view and edit: ' || pg_temp.roles('lin_zhou', 'P'), pg_temp.roles('lin_zhou', 'P') = 'viewer editor');
SELECT pg_temp.expect('the owner holds every role', pg_temp.roles('alex_chen', 'P') = 'viewer editor owner');

SELECT pg_temp.expect('someone can record a fork of another person''s public vault', pg_temp.fork_as('tom_becker', 'P', 'F') = 'ok');
SELECT pg_temp.expect('nobody can record a fork of their own vault', pg_temp.fork_as('alex_chen', 'P', 'A2') = '42501');

-- Deleting a vault that has been forked (#303).
CREATE FUNCTION pg_temp.delete_vault_as(p_user text, p_vault text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v uuid := pg_temp.fx(p_vault);
BEGIN
  PERFORM pg_temp.become(p_user);
  BEGIN
    DELETE FROM public.vaults WHERE id = v;
  EXCEPTION WHEN OTHERS THEN
    EXECUTE 'RESET ROLE';
    RETURN SQLSTATE;
  END;
  EXECUTE 'RESET ROLE';
  RETURN 'ok';
END $$;
-- The delete runs first, on its own: a subquery in the same expression would run before it.
SELECT pg_temp.delete_vault_as('alex_chen', 'P') AS deleted \gset
SELECT pg_temp.expect('the owner can delete a vault someone forked', :'deleted' = 'ok'
  AND NOT EXISTS (SELECT 1 FROM public.vaults WHERE id = pg_temp.fx('P')));
SELECT pg_temp.expect('... and the fork stays, its record without the original',
  EXISTS (SELECT 1 FROM public.vaults WHERE id = pg_temp.fx('F'))
  AND EXISTS (SELECT 1 FROM public.vault_forks WHERE forked_vault_id = pg_temp.fx('F') AND original_vault_id IS NULL));

ROLLBACK;
