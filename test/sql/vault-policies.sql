-- Who may see vaults and read or change their papers (vault_publications), through the policies in
-- supabase/migrations/20261220000000_cheaper_vault_policies.sql and
-- 20261229200000_vault_publications_members_only.sql, against the local stack with
-- test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex owns: R, private, with lin as editor and sara as viewer; A, archived, with sara as editor;
-- E, private, shared with tom's email before tom's account is linked to the share; P, public.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id, u.email FROM public.profiles AS p JOIN auth.users AS u ON u.id = p.user_id
WHERE p.username IN ('alex_chen', 'lin_zhou', 'sara_kessler', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 4 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
GRANT SELECT ON fx, who TO authenticated, anon;
CREATE FUNCTION pg_temp.uid(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = n $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); r uuid; a uuid; e uuid; p uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('policy R', alex, 'private') RETURNING id INTO r;
  INSERT INTO public.vaults (name, user_id, visibility, archived_at) VALUES ('policy A', alex, 'private', now()) RETURNING id INTO a;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('policy E', alex, 'private') RETURNING id INTO e;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('policy P', alex, 'public') RETURNING id INTO p;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, shared_with_email, shared_by, role) VALUES
    (r, pg_temp.uid('lin_zhou'), 'lin.zhou@refhub.dev', alex, 'editor'),
    (r, pg_temp.uid('sara_kessler'), 'sara.kessler@refhub.dev', alex, 'viewer'),
    (a, pg_temp.uid('sara_kessler'), 'sara.kessler@refhub.dev', alex, 'editor');
  -- A share by email that isn't linked to the account yet (one made before link_vault_share_to_account
  -- existed): the trigger would link it at once.
  ALTER TABLE public.vault_shares DISABLE TRIGGER link_vault_share_to_account;
  INSERT INTO public.vault_shares (vault_id, shared_with_email, shared_by, role) VALUES (e, 'tom.becker@refhub.dev', alex, 'editor');
  ALTER TABLE public.vault_shares ENABLE TRIGGER link_vault_share_to_account;
  INSERT INTO public.vault_publications (vault_id, title, authors, created_by)
  SELECT v, 'policy paper', '{}', alex FROM unnest(ARRAY[r, a, e, p]) AS v;
  INSERT INTO fx VALUES ('R', r), ('A', a), ('E', e), ('P', p);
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
CREATE FUNCTION pg_temp.sees_vault(p_user text, v text) RETURNS boolean LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_user, format('SELECT count(*) FROM public.vaults WHERE id = %L', pg_temp.fx(v))) = 1 $$;
CREATE FUNCTION pg_temp.reads(p_user text, v text) RETURNS boolean LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_user, format('SELECT count(*) FROM public.vault_publications WHERE vault_id = %L', pg_temp.fx(v))) > 0 $$;
-- Reads them through readable_vault_publications, the view people outside a vault read (#463).
CREATE FUNCTION pg_temp.reads_view(p_user text, v text) RETURNS boolean LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_user, format('SELECT count(*) FROM public.readable_vault_publications WHERE vault_id = %L', pg_temp.fx(v))) > 0 $$;
-- Whether an update reaches the vault's papers (a refused row is skipped, not an error).
CREATE FUNCTION pg_temp.changes(p_user text, v text) RETURNS boolean LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_user, format(
    'WITH u AS (UPDATE public.vault_publications SET notes = ''policy'' WHERE vault_id = %L RETURNING 1) SELECT count(*) FROM u', pg_temp.fx(v))) > 0 $$;
-- Whether adding a paper to the vault is allowed.
CREATE FUNCTION pg_temp.adds(p_user text, v text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  RETURN pg_temp.as_user(p_user, format(
    'WITH i AS (INSERT INTO public.vault_publications (vault_id, title, authors, created_by) VALUES (%L, ''added'', ''{}'', auth.uid()) RETURNING 1) SELECT count(*) FROM i',
    pg_temp.fx(v))) = 1;
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE = '42501' THEN RETURN false; END IF;
  RAISE;
END $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;

SELECT pg_temp.expect('the owner sees, reads and changes every vault''s papers but the archived one''s',
  pg_temp.sees_vault('alex_chen', 'R') AND pg_temp.reads('alex_chen', 'R') AND pg_temp.changes('alex_chen', 'R')
  AND pg_temp.reads('alex_chen', 'A') AND NOT pg_temp.changes('alex_chen', 'A'));
SELECT pg_temp.expect('an editor reads, changes and adds papers',
  pg_temp.sees_vault('lin_zhou', 'R') AND pg_temp.reads('lin_zhou', 'R') AND pg_temp.changes('lin_zhou', 'R') AND pg_temp.adds('lin_zhou', 'R'));
SELECT pg_temp.expect('a viewer reads papers but can''t change or add them',
  pg_temp.sees_vault('sara_kessler', 'R') AND pg_temp.reads('sara_kessler', 'R')
  AND NOT pg_temp.changes('sara_kessler', 'R') AND NOT pg_temp.adds('sara_kessler', 'R'));
SELECT pg_temp.expect('an editor of an archived vault reads it but can''t change it',
  pg_temp.sees_vault('sara_kessler', 'A') AND pg_temp.reads('sara_kessler', 'A')
  AND NOT pg_temp.changes('sara_kessler', 'A') AND NOT pg_temp.adds('sara_kessler', 'A'));
SELECT pg_temp.expect('a share by email, before it''s linked, shows the vault but not its papers',
  pg_temp.sees_vault('tom_becker', 'E') AND NOT pg_temp.reads('tom_becker', 'E') AND NOT pg_temp.changes('tom_becker', 'E'));
SELECT pg_temp.expect('a stranger sees nothing of a private vault',
  NOT pg_temp.sees_vault('tom_becker', 'R') AND NOT pg_temp.reads('tom_becker', 'R') AND NOT pg_temp.changes('tom_becker', 'R')
  AND NOT pg_temp.adds('tom_becker', 'R'));
SELECT pg_temp.expect('a stranger reads a public vault''s papers through the view only (#463), and only its owner changes them',
  pg_temp.sees_vault('tom_becker', 'P') AND NOT pg_temp.reads('tom_becker', 'P') AND pg_temp.reads_view('tom_becker', 'P')
  AND NOT pg_temp.changes('tom_becker', 'P') AND pg_temp.changes('alex_chen', 'P'));
SELECT pg_temp.expect('signed out: a public vault''s papers through the view only, nothing private',
  pg_temp.sees_vault(NULL, 'P') AND NOT pg_temp.reads(NULL, 'P') AND pg_temp.reads_view(NULL, 'P')
  AND NOT pg_temp.sees_vault(NULL, 'R') AND NOT pg_temp.reads(NULL, 'R') AND NOT pg_temp.reads_view(NULL, 'R'));
SELECT pg_temp.expect('members read the table: the owner, an editor and a viewer',
  pg_temp.reads('alex_chen', 'P') AND pg_temp.reads('lin_zhou', 'R') AND pg_temp.reads('sara_kessler', 'R'));
SELECT pg_temp.expect('the helpers aren''t open to signed-out visitors',
  pg_temp.as_user(NULL, 'SELECT cardinality(public.member_vault_ids())') = -1
  AND pg_temp.as_user(NULL, 'SELECT cardinality(public.editable_vault_ids())') = -1
  AND pg_temp.as_user(NULL, 'SELECT cardinality(public.shared_vault_ids())') = -1);

ROLLBACK;
