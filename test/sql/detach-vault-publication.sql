-- Detaching a synced paper into a copy of your own (#298): detach_vault_publication() and
-- vault_publication_sync_source() (supabase/migrations/20261217000000_detach_vault_publication.sql),
-- against the local stack with test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex owns vault A with paper X. sara keeps a copy of X in her own vault S: it follows alex's
-- edits. tom is a stranger.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'sara_kessler', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 3 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); sara uuid := pg_temp.uid('sara_kessler');
  a uuid; s uuid; x uuid; alex_copy uuid; sara_copy uuid; other uuid; tag uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('detach A', alex, 'private') RETURNING id INTO a;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('detach S', sara, 'private') RETURNING id INTO s;
  PERFORM public.create_vault_publication_as(a, '{"title": "Shared Paper", "authors": ["Ann"], "year": 2020}'::jsonb, '{}', alex);
  SELECT id, original_publication_id INTO alex_copy, x FROM public.vault_publications WHERE vault_id = a;
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, authors, year, created_by, notes)
    VALUES (s, x, 'Shared Paper', '{"Ann"}', 2020, sara, 'my own notes') RETURNING id INTO sara_copy;
  INSERT INTO public.vault_publications (vault_id, title, authors, created_by) VALUES (s, 'Other', '{}', sara) RETURNING id INTO other;
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (sara, s, 'mine') RETURNING id INTO tag;
  INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (sara_copy, tag);
  INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by) VALUES (sara_copy, other, 'cites', sara);
  -- sara's own stored PDF, kept on the shared paper's record.
  INSERT INTO public.publication_pdf_assets (user_id, publication_id, storage_provider, stored_pdf_url, status)
    VALUES (sara, x, 'google_drive', 'https://drive.example/sara.pdf', 'stored');
  INSERT INTO fx VALUES ('A', a), ('S', s), ('X', x), ('alex_copy', alex_copy), ('sara_copy', sara_copy), ('tag', tag);
END $$;
GRANT SELECT ON fx, who TO authenticated;

-- Runs p_sql as p_user; returns its jsonb result, or the error message as { error }.
CREATE FUNCTION pg_temp.as_user(p_user text, p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE result jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    EXECUTE p_sql INTO result;
  EXCEPTION WHEN OTHERS THEN
    result := jsonb_build_object('error', SQLERRM);
  END;
  EXECUTE 'RESET ROLE';
  RETURN result;
END $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
CREATE FUNCTION pg_temp.title_of(p_id uuid) RETURNS text LANGUAGE sql AS $$
  SELECT title FROM public.vault_publications WHERE id = p_id UNION ALL SELECT title FROM public.publications WHERE id = p_id LIMIT 1 $$;

-- Before: a synced copy.
SELECT pg_temp.expect('sara''s copy follows alex''s paper; alex''s own copy follows nobody',
  pg_temp.as_user('sara_kessler', format('SELECT public.vault_publication_sync_source(%L)', pg_temp.fx('sara_copy'))) @> '{"synced": true, "owner": {"username": "alex_chen"}}'::jsonb
  AND pg_temp.as_user('alex_chen', format('SELECT public.vault_publication_sync_source(%L)', pg_temp.fx('alex_copy'))) = '{"synced": false, "owner": null}'::jsonb
  AND pg_temp.as_user('tom_becker', format('SELECT public.vault_publication_sync_source(%L)', pg_temp.fx('sara_copy')))->>'synced' = 'false');
SELECT pg_temp.as_user('alex_chen', format('SELECT public.update_publication(%L, ''{"title": "Edited By Alex"}''::jsonb)', pg_temp.fx('X')));
SELECT pg_temp.expect('before detaching, alex''s edit reaches sara''s copy', pg_temp.title_of(pg_temp.fx('sara_copy')) = 'Edited By Alex');

-- Who can't detach.
SELECT pg_temp.expect('a stranger can''t detach sara''s copy, and alex can''t detach a copy of his own paper',
  pg_temp.as_user('tom_becker', format('SELECT public.detach_vault_publication(%L)', pg_temp.fx('sara_copy'))) ? 'error'
  AND pg_temp.as_user('alex_chen', format('SELECT public.detach_vault_publication(%L)', pg_temp.fx('alex_copy'))) ? 'error');

-- Detaching.
-- Once, kept: the checks below read the result.
CREATE TEMP TABLE detached AS
  SELECT pg_temp.as_user('sara_kessler', format('SELECT public.detach_vault_publication(%L)', pg_temp.fx('sara_copy'))) AS r;
SELECT pg_temp.expect('detaching gives the copy a record of sara''s own, with its fields, and the date',
  (SELECT r->>'detached_at' IS NOT NULL
      AND (r->>'original_publication_id')::uuid <> pg_temp.fx('X')
      AND (SELECT p.user_id = pg_temp.uid('sara_kessler') AND p.title = 'Edited By Alex' AND p.authors = '{"Ann"}' FROM public.publications AS p WHERE p.id = (r->>'original_publication_id')::uuid)
   FROM detached));
SELECT pg_temp.expect('it no longer counts as synced, and detaching again is refused',
  pg_temp.as_user('sara_kessler', format('SELECT public.vault_publication_sync_source(%L)', pg_temp.fx('sara_copy')))->>'synced' = 'false'
  AND pg_temp.as_user('sara_kessler', format('SELECT public.detach_vault_publication(%L)', pg_temp.fx('sara_copy'))) ? 'error');

-- Nothing syncs either way.
SELECT pg_temp.as_user('alex_chen', format('SELECT public.update_publication(%L, ''{"title": "Alex Again"}''::jsonb)', pg_temp.fx('X')));
SELECT pg_temp.expect('alex''s later edit stays out of sara''s copy', pg_temp.title_of(pg_temp.fx('sara_copy')) = 'Edited By Alex');
SELECT pg_temp.as_user('sara_kessler', format('SELECT public.update_vault_publication(%L, ''{"title": "Sara''''s Title"}''::jsonb)', pg_temp.fx('sara_copy')));
SELECT pg_temp.expect('sara''s edit reaches her own record, not alex''s paper or copy',
  pg_temp.title_of(pg_temp.fx('X')) = 'Alex Again' AND pg_temp.title_of(pg_temp.fx('alex_copy')) = 'Alex Again'
  AND (SELECT p.title FROM public.publications AS p JOIN public.vault_publications AS vp ON vp.original_publication_id = p.id WHERE vp.id = pg_temp.fx('sara_copy')) = 'Sara''s Title');

-- What stays.
SELECT pg_temp.expect('the copy keeps its tags, notes and relations',
  EXISTS (SELECT 1 FROM public.publication_tags WHERE vault_publication_id = pg_temp.fx('sara_copy') AND tag_id = pg_temp.fx('tag'))
  AND (SELECT notes FROM public.vault_publications WHERE id = pg_temp.fx('sara_copy')) = 'my own notes'
  AND EXISTS (SELECT 1 FROM public.publication_relations WHERE publication_id = pg_temp.fx('sara_copy')));
SELECT pg_temp.expect('sara''s stored PDF moves onto the copy, and the shared paper''s stays',
  EXISTS (SELECT 1 FROM public.publication_pdf_assets WHERE vault_publication_id = pg_temp.fx('sara_copy') AND stored_pdf_url = 'https://drive.example/sara.pdf' AND user_id = pg_temp.uid('sara_kessler'))
  AND EXISTS (SELECT 1 FROM public.publication_pdf_assets WHERE publication_id = pg_temp.fx('X') AND vault_publication_id IS NULL));

-- An archived vault's papers can't change.
UPDATE public.vaults SET archived_at = now() WHERE id = pg_temp.fx('S');
INSERT INTO public.vault_publications (vault_id, original_publication_id, title, authors, created_by)
  SELECT pg_temp.fx('S'), pg_temp.fx('X'), 'Another copy', '{}', pg_temp.uid('sara_kessler');
SELECT pg_temp.expect('a copy in an archived vault can''t be detached',
  pg_temp.as_user('sara_kessler', format('SELECT public.detach_vault_publication(%L)',
    (SELECT id FROM public.vault_publications WHERE title = 'Another copy'))) ? 'error');

ROLLBACK;
