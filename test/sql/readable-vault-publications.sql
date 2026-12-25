-- A paper's notes, reading state and star are for its vault's members only (#463):
-- readable_vault_publications and the functions that read through it
-- (supabase/migrations/20261229100000_readable_vault_publications.sql), against the local stack
-- with test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex owns public vault P, shared with sara as a viewer, private vault H and protected vault R
-- (visible on request only). P's paper "Kappa"
-- has notes mentioning "quokka", is read and starred, and has a highlight note. tom is a stranger.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'sara_kessler', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 3 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
GRANT SELECT ON fx, who TO anon, authenticated;
CREATE FUNCTION pg_temp.uid(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = n $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
-- Sets who the next statements run as: a username, or signed out when null.
CREATE FUNCTION pg_temp.become(p_user text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_user IS NULL THEN
    PERFORM set_config('request.jwt.claims', '{"role": "anon"}', true);
    PERFORM set_config('request.jwt.claim.sub', '', true);
    EXECUTE 'SET LOCAL ROLE anon';
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
  END IF;
END $$;
-- Runs a query returning jsonb as a user (or signed out).
CREATE FUNCTION pg_temp.json_as(p_user text, p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE result jsonb;
BEGIN
  PERFORM pg_temp.become(p_user);
  EXECUTE p_sql INTO result;
  EXECUTE 'RESET ROLE';
  RETURN result;
END $$;
-- Runs a statement as a user (or signed out); returns the error's SQLSTATE, or 'ok'.
CREATE FUNCTION pg_temp.run_as(p_user text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE state text := 'ok';
BEGIN
  PERFORM pg_temp.become(p_user);
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    state := SQLSTATE;
  END;
  EXECUTE 'RESET ROLE';
  RETURN state;
END $$;
-- The view's rows a user can see, as jsonb objects keyed by title.
CREATE FUNCTION pg_temp.seen(p_user text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.json_as(p_user, format(
    'SELECT COALESCE(jsonb_object_agg(title, to_jsonb(r)), %L) FROM public.readable_vault_publications AS r WHERE vault_id IN (%L, %L, %L)',
    '{}', pg_temp.fx('P'), pg_temp.fx('H'), pg_temp.fx('R'))) $$;
CREATE FUNCTION pg_temp.blank(p jsonb) RETURNS boolean LANGUAGE sql AS $$
  SELECT p ? 'notes' AND p->'notes' = 'null'::jsonb AND p->>'reading_state' = 'unread' AND (p->>'important')::boolean = false $$;
CREATE FUNCTION pg_temp.full_fields(p jsonb) RETURNS boolean LANGUAGE sql AS $$
  SELECT p->>'notes' = 'my quokka notes' AND p->>'reading_state' = 'read' AND (p->>'important')::boolean $$;
CREATE FUNCTION pg_temp.page(p_user text, p_filters text DEFAULT '[]', p_query text DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.json_as(p_user, format('SELECT public.list_vault_papers(%L, %L, %L::jsonb, %L, %L)',
    pg_temp.fx('P'), p_query, p_filters, 'title', 'asc')) $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); p uuid; h uuid; r uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility, public_slug) VALUES ('readable P', alex, 'public', 'readable-p-test') RETURNING id INTO p;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('readable H', alex, 'private') RETURNING id INTO h;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('readable R', alex, 'protected') RETURNING id INTO r;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, shared_by, role) VALUES (p, pg_temp.uid('sara_kessler'), alex, 'viewer');
  INSERT INTO public.vault_publications (vault_id, title, authors, year, created_by, notes, reading_state, important, featured, featured_note)
  VALUES (p, 'Kappa', '{"Kim"}', 2020, alex, 'my quokka notes', 'read', true, true, 'a highlight for everyone'),
         (h, 'Hidden', '{"Hal"}', 2021, alex, 'hidden notes', 'read', true, false, NULL),
         (r, 'Guarded', '{"Gus"}', 2022, alex, 'guarded notes', 'read', true, false, NULL);
  INSERT INTO fx VALUES ('P', p), ('H', h), ('R', r);
  INSERT INTO fx SELECT lower(title), id FROM public.vault_publications WHERE vault_id IN (p, h, r);
END $$;

-- The view.
SELECT pg_temp.expect('the view has the table''s columns, in order',
  (SELECT array_agg(column_name::text ORDER BY ordinal_position) FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'readable_vault_publications')
  = (SELECT array_agg(column_name::text ORDER BY ordinal_position) FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'vault_publications'));
SELECT pg_temp.expect('signed out: a public vault''s paper, with notes, reading state and star blank',
  pg_temp.blank(pg_temp.seen(NULL)->'Kappa') AND pg_temp.seen(NULL)->'Kappa'->>'title' = 'Kappa');
SELECT pg_temp.expect('signed out: the highlight note stays',
  pg_temp.seen(NULL)->'Kappa'->>'featured_note' = 'a highlight for everyone');
SELECT pg_temp.expect('signed out: a private vault''s paper is not there', NOT pg_temp.seen(NULL) ? 'Hidden');
SELECT pg_temp.expect('a stranger: the same blanks, and no private vault',
  pg_temp.blank(pg_temp.seen('tom_becker')->'Kappa') AND NOT pg_temp.seen('tom_becker') ? 'Hidden');
SELECT pg_temp.expect('signed out: a protected vault''s paper is not there (protected is not public)',
  NOT pg_temp.seen(NULL) ? 'Guarded');
SELECT pg_temp.expect('a stranger: no protected vault either', NOT pg_temp.seen('tom_becker') ? 'Guarded');
SELECT pg_temp.expect('the owner sees the protected vault''s paper in full',
  pg_temp.seen('alex_chen')->'Guarded'->>'notes' = 'guarded notes');
SELECT pg_temp.expect('the owner sees everything',
  pg_temp.full_fields(pg_temp.seen('alex_chen')->'Kappa') AND pg_temp.seen('alex_chen')->'Hidden'->>'notes' = 'hidden notes');
SELECT pg_temp.expect('a member with a viewer share sees everything',
  pg_temp.full_fields(pg_temp.seen('sara_kessler')->'Kappa'));
SELECT pg_temp.expect('nobody writes through the view, and only SELECT is granted',
  NOT EXISTS (SELECT 1 FROM information_schema.role_table_grants WHERE table_name = 'readable_vault_publications'
              AND grantee IN ('anon', 'authenticated', 'service_role') AND privilege_type <> 'SELECT') AND
  pg_temp.run_as(NULL, format('UPDATE public.readable_vault_publications SET title = %L WHERE id = %L', 'x', pg_temp.fx('kappa'))) <> 'ok'
  AND pg_temp.run_as('tom_becker', format('DELETE FROM public.readable_vault_publications WHERE id = %L', pg_temp.fx('kappa'))) <> 'ok'
  AND pg_temp.run_as('alex_chen', format('UPDATE public.readable_vault_publications SET notes = %L WHERE id = %L', 'x', pg_temp.fx('kappa'))) <> 'ok'
  AND (SELECT title = 'Kappa' AND notes = 'my quokka notes' FROM public.vault_publications WHERE id = pg_temp.fx('kappa')));

-- The vault page's paging function.
SELECT pg_temp.expect('list_vault_papers: a stranger gets the paper with the fields blank',
  pg_temp.blank(pg_temp.page('tom_becker')->'papers'->0) AND pg_temp.blank(pg_temp.page(NULL)->'papers'->0));
SELECT pg_temp.expect('list_vault_papers: the owner gets them',
  pg_temp.full_fields(pg_temp.page('alex_chen')->'papers'->0));
SELECT pg_temp.expect('list_vault_papers: filtering or searching on notes finds nothing for a stranger',
  jsonb_array_length(pg_temp.page('tom_becker', json_build_array(json_build_object('field', 'notes', 'operator', 'contains', 'value', 'quokka'))::text)->'papers') = 0
  AND jsonb_array_length(pg_temp.page(NULL, '[]', 'quokka')->'papers') = 0);
SELECT pg_temp.expect('list_vault_papers: the owner can still filter on notes',
  jsonb_array_length(pg_temp.page('alex_chen', json_build_array(json_build_object('field', 'notes', 'operator', 'contains', 'value', 'quokka'))::text)->'papers') = 1);

-- The codex.
SELECT pg_temp.expect('codex: notes never put a paper on a topic',
  pg_temp.json_as(NULL, format('SELECT COALESCE(jsonb_agg(m.id), %L) FROM public.codex_public_papers_mentioning(%L) AS m(id)', '[]', 'quokka')) = '[]'::jsonb);
SELECT pg_temp.expect('codex: a topic page never says "mentioned in notes"',
  pg_temp.json_as(NULL, format('SELECT COALESCE(jsonb_agg(m.signals), %L) FROM public.codex_topic_matches(%L) AS m', '[]', 'quokka')) = '[]'::jsonb);

-- Still readable to visitors: the paper's tags, relations and the owner's profile.
SELECT pg_temp.expect('signed out: the owner''s profile is still readable',
  pg_temp.json_as(NULL, format('SELECT to_jsonb(count(*)) FROM public.profiles WHERE user_id = %L', pg_temp.uid('alex_chen'))) = '1'::jsonb);

ROLLBACK;
