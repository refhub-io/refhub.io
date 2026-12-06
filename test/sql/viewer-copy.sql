-- Copying a paper out of a vault you can only view (#339), against the local stack with test/seed.sh's
-- users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex owns a private vault P shared with marcus as viewer, and a public vault Q; each holds a paper.
-- marcus and sara (a stranger) each own a vault of their own. The web app copies with
-- create_vault_publication(): a new paper of the copier's, which needs edit rights on the target
-- vault only, never on the vault the paper came from.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'marcus_webb', 'sara_kessler');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 3 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); p uuid; q uuid; m uuid; s uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test P', alex, 'private') RETURNING id INTO p;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test Q', alex, 'public') RETURNING id INTO q;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, role, shared_by) VALUES (p, pg_temp.uid('marcus_webb'), 'viewer', alex);
  PERFORM public.create_vault_publication_as(p, '{"title": "Shared Paper", "doi": "10.9/shared"}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(q, '{"title": "Public Paper"}'::jsonb, '{}', alex);
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('marcus own', pg_temp.uid('marcus_webb'), 'private') RETURNING id INTO m;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('sara own', pg_temp.uid('sara_kessler'), 'private') RETURNING id INTO s;
  INSERT INTO fx VALUES ('P', p), ('Q', q), ('M', m), ('S', s);
END $$;
GRANT SELECT ON fx, who TO authenticated;

CREATE FUNCTION pg_temp.as_user(p_user text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    EXECUTE p_sql;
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
CREATE FUNCTION pg_temp.copy_sql(p_vault text, p_title text) RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT public.create_vault_publication(%L, %L::jsonb, %L)', pg_temp.fx(p_vault), json_build_object('title', p_title)::text, '{}') $$;

SELECT pg_temp.expect('a viewer can copy a shared paper into a vault of their own',
  pg_temp.as_user('marcus_webb', pg_temp.copy_sql('M', 'Shared Paper')) = 'ok');
SELECT pg_temp.expect('... and the copy is their own paper, not tied to the owner''s',
  (SELECT p.user_id FROM public.vault_publications vp JOIN public.publications p ON p.id = vp.original_publication_id
   WHERE vp.vault_id = pg_temp.fx('M') AND vp.title = 'Shared Paper') = pg_temp.uid('marcus_webb'));
SELECT pg_temp.expect('a viewer still can''t add it to the vault they only view',
  pg_temp.as_user('marcus_webb', pg_temp.copy_sql('P', 'Shared Paper again')) = '42501');
SELECT pg_temp.expect('a stranger can copy a public vault''s paper into their own vault, not into the public one',
  pg_temp.as_user('sara_kessler', pg_temp.copy_sql('S', 'Public Paper')) = 'ok'
  AND pg_temp.as_user('sara_kessler', pg_temp.copy_sql('Q', 'Public Paper')) = '42501');
SELECT pg_temp.expect('the source vaults are unchanged',
  (SELECT count(*) FROM public.vault_publications WHERE vault_id IN (pg_temp.fx('P'), pg_temp.fx('Q'))) = 2);

ROLLBACK;
