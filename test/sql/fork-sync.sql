-- Syncing a fork from its original (#297): init_fork_baselines() and apply_fork_sync()
-- (supabase/migrations/20270101000000_fork_sync.sql), against the local stack with test/seed.sh's
-- users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex owns the public vault O with papers P1 and P2 (P1 tagged area › maps, P1 cites P2). sara
-- forked it into F (copies with the same canons) and added a paper of her own. tom is a stranger.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'sara_kessler', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 3 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;
-- The token a client sends for a field value it showed: md5 of its jsonb text.
CREATE FUNCTION pg_temp.tok(v jsonb) RETURNS text LANGUAGE sql AS $$ SELECT md5(coalesce(v::text, 'null')) $$;
CREATE FUNCTION pg_temp.field_of(p_id uuid, p_field text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT to_jsonb(vp) -> p_field FROM public.vault_publications AS vp WHERE vp.id = p_id $$;
CREATE FUNCTION pg_temp.baseline_of(p_id uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('fields', b.fields, 'tags', b.tags) FROM public.fork_paper_baselines AS b WHERE b.vault_publication_id = p_id $$;
CREATE FUNCTION pg_temp.sync_of(p_fork uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT st.state FROM public.fork_sync_state AS st WHERE st.forked_vault_id = p_fork $$;
CREATE FUNCTION pg_temp.copy_of(p_fork uuid, p_canon uuid) RETURNS uuid LANGUAGE sql AS $$
  SELECT vp.id FROM public.vault_publications AS vp WHERE vp.vault_id = p_fork AND vp.original_publication_id = p_canon ORDER BY vp.created_at LIMIT 1 $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); sara uuid := pg_temp.uid('sara_kessler');
  o uuid; f uuid; p1 uuid; p2 uuid; c1 uuid; c2 uuid; area uuid; maps uuid; f1 uuid; f2 uuid; own uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility, public_slug) VALUES ('sync O', alex, 'public', 'sync-o-test') RETURNING id INTO o;
  PERFORM public.create_vault_publication_as(o, '{"title": "Paper One", "authors": ["Ann"], "year": 2020}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(o, '{"title": "Paper Two", "authors": ["Bo"], "year": 2021}'::jsonb, '{}', alex);
  SELECT id, original_publication_id INTO p1, c1 FROM public.vault_publications WHERE vault_id = o AND title = 'Paper One';
  SELECT id, original_publication_id INTO p2, c2 FROM public.vault_publications WHERE vault_id = o AND title = 'Paper Two';
  INSERT INTO public.tags (user_id, vault_id, name, color) VALUES (alex, o, 'area', '#111111') RETURNING id INTO area;
  INSERT INTO public.tags (user_id, vault_id, name, color, parent_id) VALUES (alex, o, 'maps', '#ff0000', area) RETURNING id INTO maps;
  INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (p1, maps);
  INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by) VALUES (p1, p2, 'cites', alex);
  -- sara's fork, as forkVault makes it: copies with the same canons, no tags, no relations.
  INSERT INTO public.vaults (name, user_id, visibility, public_slug) VALUES ('sync O (Fork)', sara, 'public', 'sync-o-test-fork') RETURNING id INTO f;
  INSERT INTO public.vault_forks (original_vault_id, forked_vault_id, forked_by) VALUES (o, f, sara);
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, authors, year, created_by) VALUES (f, c1, 'Paper One', '{"Ann"}', 2020, sara) RETURNING id INTO f1;
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, authors, year, created_by) VALUES (f, c2, 'Paper Two', '{"Bo"}', 2021, sara) RETURNING id INTO f2;
  INSERT INTO public.vault_publications (vault_id, title, authors, created_by) VALUES (f, 'Sara Own', '{}', sara) RETURNING id INTO own;
  INSERT INTO fx VALUES ('O', o), ('F', f), ('P1', p1), ('P2', p2), ('C1', c1), ('C2', c2), ('F1', f1), ('F2', f2), ('own', own);
END $$;
GRANT SELECT ON fx, who TO authenticated;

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
-- Applies decisions to sara's fork as p_user, in a statement of its own (a check in the same
-- statement wouldn't see the function's writes); the result (or { error }) is kept for last().
CREATE TEMP TABLE lastres (r jsonb);
GRANT ALL ON lastres TO authenticated;
CREATE FUNCTION pg_temp.apply(p_user text, p_decisions jsonb, p_final boolean DEFAULT true) RETURNS void LANGUAGE sql AS $$
  DELETE FROM lastres;
  INSERT INTO lastres SELECT pg_temp.as_user(p_user, format('SELECT public.apply_fork_sync(%L, %L::jsonb, %L)', pg_temp.fx('F'), p_decisions, p_final)) $$;
CREATE FUNCTION pg_temp.last() RETURNS jsonb LANGUAGE sql AS $$ SELECT r FROM lastres $$;

-- init
SELECT pg_temp.as_user('sara_kessler', format('SELECT to_jsonb(public.init_fork_baselines(%L))', pg_temp.fx('F')));
SELECT pg_temp.expect('init: the copies get a baseline of their fields with no tags; sara''s own paper gets none',
  pg_temp.baseline_of(pg_temp.fx('F1')) -> 'fields' ->> 'title' = 'Paper One'
  AND pg_temp.baseline_of(pg_temp.fx('F1')) -> 'tags' = '[]'::jsonb
  AND pg_temp.baseline_of(pg_temp.fx('own')) IS NULL);
SELECT pg_temp.expect('init: known_papers are the original''s canons, nothing declined, no relations',
  (pg_temp.sync_of(pg_temp.fx('F')) -> 'known_papers') @> jsonb_build_array(pg_temp.fx('C1'), pg_temp.fx('C2'))
  AND jsonb_array_length(pg_temp.sync_of(pg_temp.fx('F')) -> 'known_papers') = 2
  AND pg_temp.sync_of(pg_temp.fx('F')) -> 'declined_papers' = '[]'::jsonb
  AND pg_temp.sync_of(pg_temp.fx('F')) -> 'relations' = '[]'::jsonb);
SELECT pg_temp.expect('sync state is its own table: vault_forks (public) carries none of it',
  NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'vault_forks' AND column_name = 'sync_baseline'));
SELECT pg_temp.expect('a stranger can''t set up baselines for sara''s fork',
  pg_temp.as_user('tom_becker', format('SELECT to_jsonb(public.init_fork_baselines(%L))', pg_temp.fx('F'))) ? 'error');

-- fields: accept, reject, stale, client values ignored
UPDATE public.vault_publications SET title = 'Paper One, Revised', year = 2022 WHERE id = pg_temp.fx('P1');
SELECT pg_temp.apply('sara_kessler', jsonb_build_object('fields', jsonb_build_array(
    jsonb_build_object('vault_publication_id', pg_temp.fx('F1'), 'field', 'title', 'accept', true, 'seen', pg_temp.tok('"Paper One, Revised"'), 'title', 'SNEAKY'),
    jsonb_build_object('vault_publication_id', pg_temp.fx('F1'), 'field', 'year', 'accept', false, 'seen', pg_temp.tok('2022')))));
SELECT pg_temp.expect('accepting a field writes the original''s current value to the fork and moves the baseline; a rejected one moves only the baseline',
  pg_temp.last() -> 'stale' = '0'
  AND pg_temp.field_of(pg_temp.fx('F1'), 'title') = '"Paper One, Revised"'
  AND pg_temp.field_of(pg_temp.fx('F1'), 'year') = '2020'
  AND pg_temp.baseline_of(pg_temp.fx('F1')) -> 'fields' -> 'title' = '"Paper One, Revised"'
  AND pg_temp.baseline_of(pg_temp.fx('F1')) -> 'fields' -> 'year' = '2022'
  AND pg_temp.field_of(pg_temp.fx('P1'), 'title') = '"Paper One, Revised"');
UPDATE public.vault_publications SET abstract = 'second edit' WHERE id = pg_temp.fx('P1');
SELECT pg_temp.apply('sara_kessler', jsonb_build_object('fields', jsonb_build_array(
    jsonb_build_object('vault_publication_id', pg_temp.fx('F1'), 'field', 'abstract', 'accept', true, 'seen', pg_temp.tok('"first edit"')))));
SELECT pg_temp.expect('a field that changed again after the review is skipped as stale and not written',
  pg_temp.last() -> 'stale' = '1'
  AND pg_temp.field_of(pg_temp.fx('F1'), 'abstract') = 'null');

-- tags
SELECT pg_temp.apply('sara_kessler', jsonb_build_object('tags', jsonb_build_array(
    jsonb_build_object('vault_publication_id', pg_temp.fx('F1'), 'path', 'area › maps', 'op', 'add', 'accept', true))));
SELECT pg_temp.expect('accepting a tag creates it in the fork with its parent chain and colour, assigns it, and records it in the baseline',
  NOT (pg_temp.last() ? 'error')
  AND EXISTS (SELECT 1 FROM public.tags AS c JOIN public.tags AS p ON p.id = c.parent_id
              JOIN public.publication_tags AS pt ON pt.tag_id = c.id
              WHERE c.vault_id = pg_temp.fx('F') AND c.name = 'maps' AND c.color = '#ff0000' AND p.name = 'area'
                AND pt.vault_publication_id = pg_temp.fx('F1'))
  AND pg_temp.baseline_of(pg_temp.fx('F1')) -> 'tags' ? 'area › maps');
-- alex takes the tag off P1 again
DELETE FROM public.publication_tags WHERE vault_publication_id = pg_temp.fx('P1');
SELECT pg_temp.apply('sara_kessler', jsonb_build_object('tags', jsonb_build_array(
    jsonb_build_object('vault_publication_id', pg_temp.fx('F1'), 'path', 'area › maps', 'op', 'remove', 'accept', true))));
SELECT pg_temp.expect('when the original removes it, accepting unassigns it in the fork and drops it from the baseline',
  NOT (pg_temp.last() ? 'error')
  AND NOT EXISTS (SELECT 1 FROM public.publication_tags AS pt JOIN public.tags AS t ON t.id = pt.tag_id
                  WHERE pt.vault_publication_id = pg_temp.fx('F1') AND t.name = 'maps')
  AND NOT (pg_temp.baseline_of(pg_temp.fx('F1')) -> 'tags' ? 'area › maps'));

-- relations: add, then retype in place
SELECT pg_temp.apply('sara_kessler', jsonb_build_object('relations', jsonb_build_array(
    jsonb_build_object('from_canon', pg_temp.fx('C1'), 'to_canon', pg_temp.fx('C2'), 'type', 'cites', 'op', 'add', 'accept', true))));
SELECT pg_temp.expect('accepting a relation links the two fork papers and records it',
  NOT (pg_temp.last() ? 'error')
  AND EXISTS (SELECT 1 FROM public.publication_relations WHERE publication_id = pg_temp.fx('F1') AND related_publication_id = pg_temp.fx('F2') AND relation_type = 'cites')
  AND pg_temp.sync_of(pg_temp.fx('F')) -> 'relations' @> jsonb_build_array(jsonb_build_array(pg_temp.fx('C1'), 'cites', pg_temp.fx('C2'))));
UPDATE public.publication_relations SET relation_type = 'extends' WHERE publication_id = pg_temp.fx('P1');
SELECT pg_temp.apply('sara_kessler', jsonb_build_object('relations', jsonb_build_array(
    jsonb_build_object('from_canon', pg_temp.fx('C1'), 'to_canon', pg_temp.fx('C2'), 'type', 'extends', 'op', 'retype', 'accept', true))));
SELECT pg_temp.expect('a retype updates the fork''s link in place',
  NOT (pg_temp.last() ? 'error')
  AND (SELECT count(*) FROM public.publication_relations WHERE publication_id = pg_temp.fx('F1') AND related_publication_id = pg_temp.fx('F2')) = 1
  AND EXISTS (SELECT 1 FROM public.publication_relations WHERE publication_id = pg_temp.fx('F1') AND relation_type = 'extends')
  AND pg_temp.sync_of(pg_temp.fx('F')) -> 'relations' @> jsonb_build_array(jsonb_build_array(pg_temp.fx('C1'), 'extends', pg_temp.fx('C2'))));

-- new papers: accept one (with its tags and links), decline another
DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); p3 uuid; c3 uuid; p4 uuid; c4 uuid; t uuid;
BEGIN
  PERFORM public.create_vault_publication_as(pg_temp.fx('O'), '{"title": "Paper Three", "authors": ["Cy"], "year": 2023}'::jsonb, '{}', alex);
  PERFORM public.create_vault_publication_as(pg_temp.fx('O'), '{"title": "Paper Four", "authors": ["Di"], "year": 2024}'::jsonb, '{}', alex);
  SELECT id, original_publication_id INTO p3, c3 FROM public.vault_publications WHERE vault_id = pg_temp.fx('O') AND title = 'Paper Three';
  SELECT id, original_publication_id INTO p4, c4 FROM public.vault_publications WHERE vault_id = pg_temp.fx('O') AND title = 'Paper Four';
  SELECT id INTO t FROM public.tags WHERE vault_id = pg_temp.fx('O') AND name = 'maps';
  INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (p3, t);
  INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by) VALUES (p3, pg_temp.fx('P2'), 'cites', alex);
  INSERT INTO fx VALUES ('P3', p3), ('C3', c3), ('P4', p4), ('C4', c4);
END $$;
SELECT pg_temp.apply('sara_kessler', jsonb_build_object('papers_added', jsonb_build_array(
    jsonb_build_object('canon', pg_temp.fx('C3'), 'accept', true),
    jsonb_build_object('canon', pg_temp.fx('C4'), 'accept', false))));
SELECT pg_temp.expect('accepting a new paper copies it with its tags, its links to fork papers and a baseline; a declined one is remembered',
  NOT (pg_temp.last() ? 'error')
  AND pg_temp.copy_of(pg_temp.fx('F'), pg_temp.fx('C3')) IS NOT NULL
  AND pg_temp.copy_of(pg_temp.fx('F'), pg_temp.fx('C4')) IS NULL
  AND pg_temp.baseline_of(pg_temp.copy_of(pg_temp.fx('F'), pg_temp.fx('C3'))) -> 'tags' ? 'area › maps'
  AND EXISTS (SELECT 1 FROM public.publication_tags AS pt JOIN public.tags AS t ON t.id = pt.tag_id
              WHERE pt.vault_publication_id = pg_temp.copy_of(pg_temp.fx('F'), pg_temp.fx('C3')) AND t.name = 'maps' AND t.vault_id = pg_temp.fx('F'))
  AND EXISTS (SELECT 1 FROM public.publication_relations WHERE publication_id = pg_temp.copy_of(pg_temp.fx('F'), pg_temp.fx('C3')) AND related_publication_id = pg_temp.fx('F2'))
  AND (pg_temp.sync_of(pg_temp.fx('F')) -> 'declined_papers') ? pg_temp.fx('C4')::text
  AND (pg_temp.sync_of(pg_temp.fx('F')) -> 'known_papers') ? pg_temp.fx('C3')::text
  AND (pg_temp.sync_of(pg_temp.fx('F')) -> 'known_papers') ? pg_temp.fx('C4')::text);
SELECT pg_temp.expect('the new copy has no notes and is unread and unstarred',
  (SELECT notes IS NULL AND NOT important FROM public.vault_publications WHERE id = pg_temp.copy_of(pg_temp.fx('F'), pg_temp.fx('C3'))));

-- removed papers: keep one, remove another
DELETE FROM public.vault_publications WHERE id IN (pg_temp.fx('P2'), pg_temp.fx('P3'));
SELECT pg_temp.apply('sara_kessler', jsonb_build_object('papers_removed', jsonb_build_array(
    jsonb_build_object('vault_publication_id', pg_temp.fx('F2'), 'accept', false),
    jsonb_build_object('vault_publication_id', pg_temp.copy_of(pg_temp.fx('F'), pg_temp.fx('C3')), 'accept', true))));
SELECT pg_temp.expect('keeping a removed paper makes it sara''s own (no baseline); removing one deletes it from the fork only',
  NOT (pg_temp.last() ? 'error')
  AND EXISTS (SELECT 1 FROM public.vault_publications WHERE id = pg_temp.fx('F2'))
  AND pg_temp.baseline_of(pg_temp.fx('F2')) IS NULL
  AND pg_temp.copy_of(pg_temp.fx('F'), pg_temp.fx('C3')) IS NULL
  AND NOT ((pg_temp.sync_of(pg_temp.fx('F')) -> 'known_papers') ? pg_temp.fx('C2')::text));

-- a declined paper the original removes is forgotten, so re-adding it would offer it again
DELETE FROM public.vault_publications WHERE id = pg_temp.fx('P4');
SELECT pg_temp.apply('sara_kessler', '{}'::jsonb);
SELECT pg_temp.expect('a declined paper that left the original is no longer declined',
  NOT ((pg_temp.sync_of(pg_temp.fx('F')) -> 'declined_papers') ? pg_temp.fx('C4')::text));

-- who may sync
SELECT pg_temp.apply('tom_becker', jsonb_build_object('fields', jsonb_build_array(
    jsonb_build_object('vault_publication_id', pg_temp.fx('F1'), 'field', 'year', 'accept', true, 'seen', pg_temp.tok('2022')))));
SELECT pg_temp.expect('a stranger can''t apply to sara''s fork, and nothing changes',
  pg_temp.last() ->> 'error' ILIKE '%forbidden%'
  AND pg_temp.field_of(pg_temp.fx('F1'), 'year') = '2020');
UPDATE public.vaults SET visibility = 'private' WHERE id = pg_temp.fx('O');
SELECT pg_temp.apply('sara_kessler', '{}'::jsonb);
SELECT pg_temp.expect('once the original is private to sara, sync is refused',
  pg_temp.last() ->> 'error' ILIKE '%original_unavailable%');
SELECT pg_temp.expect('sara can''t write baselines herself',
  pg_temp.as_user('sara_kessler', format('INSERT INTO public.fork_paper_baselines (vault_publication_id, fields) VALUES (%L, ''{}'') RETURNING to_jsonb(vault_publication_id)', pg_temp.fx('own'))) ? 'error');
SELECT pg_temp.expect('sara can read her fork''s baselines; tom can''t',
  (pg_temp.as_user('sara_kessler', 'SELECT to_jsonb(count(*)) FROM public.fork_paper_baselines') )::int >= 1
  AND (pg_temp.as_user('tom_becker', format('SELECT to_jsonb(count(*)) FROM public.fork_paper_baselines AS b JOIN public.vault_publications AS vp ON vp.id = b.vault_publication_id WHERE vp.vault_id = %L', pg_temp.fx('F'))))::int = 0);

SELECT pg_temp.expect('a stranger can''t read sara''s sync state; sara can',
  (pg_temp.as_user('tom_becker', format('SELECT to_jsonb(count(*)) FROM public.fork_sync_state WHERE forked_vault_id = %L', pg_temp.fx('F'))))::int = 0
  AND (pg_temp.as_user('sara_kessler', format('SELECT to_jsonb(count(*)) FROM public.fork_sync_state WHERE forked_vault_id = %L', pg_temp.fx('F'))))::int = 1);
SELECT pg_temp.expect('with the original private to her, sara can''t set up baselines either',
  pg_temp.as_user('sara_kessler', format('SELECT to_jsonb(public.init_fork_baselines(%L))', pg_temp.fx('F'))) ->> 'error' ILIKE '%original_unavailable%');
-- A tag whose parent is in someone else's vault: its path stops at the paper's own vault.
DO $$
DECLARE t uuid; mine uuid;
BEGIN
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (pg_temp.uid('tom_becker'), NULL, 'toms secret') RETURNING id INTO t;
  INSERT INTO public.tags (user_id, vault_id, name, parent_id) VALUES (pg_temp.uid('alex_chen'), pg_temp.fx('O'), 'leafy', t) RETURNING id INTO mine;
  INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (pg_temp.fx('P1'), mine);
END $$;
SELECT pg_temp.expect('a tag path never includes a tag from outside the paper''s vault',
  NOT (public._fork_tag_paths(pg_temp.fx('P1'))::text ILIKE '%toms secret%'));

-- A tag name the fork already uses elsewhere: names are unique per vault, so it's reused.
UPDATE public.vaults SET visibility = 'public' WHERE id = pg_temp.fx('O');
DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); sara uuid := pg_temp.uid('sara_kessler'); t uuid; mine uuid; tagged uuid;
BEGIN
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (sara, pg_temp.fx('F'), 'shared name') RETURNING id INTO mine;
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (alex, pg_temp.fx('O'), 'parent x') RETURNING id INTO t;
  INSERT INTO public.tags (user_id, vault_id, name, parent_id) VALUES (alex, pg_temp.fx('O'), 'shared name', t) RETURNING id INTO tagged;
  INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (pg_temp.fx('P1'), tagged);
  INSERT INTO fx VALUES ('sara_shared', mine);
END $$;
SELECT pg_temp.apply('sara_kessler', jsonb_build_object('tags', jsonb_build_array(
    jsonb_build_object('vault_publication_id', pg_temp.fx('F1'), 'path', 'parent x › shared name', 'op', 'add', 'accept', true))));
SELECT pg_temp.expect('accepting a tag whose name the fork already uses under another parent reuses that tag instead of failing',
  NOT (pg_temp.last() ? 'error')
  AND EXISTS (SELECT 1 FROM public.publication_tags WHERE vault_publication_id = pg_temp.fx('F1') AND tag_id = pg_temp.fx('sara_shared')));

-- A fork the migration set up is marked, so its first sync can say it can't tell edits apart.
DO $$
DECLARE sara uuid := pg_temp.uid('sara_kessler'); f2 uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility, public_slug) VALUES ('sync O (Fork 2)', sara, 'public', 'sync-o-test-fork-2') RETURNING id INTO f2;
  INSERT INTO public.vault_forks (original_vault_id, forked_vault_id, forked_by) VALUES (pg_temp.fx('O'), f2, sara);
  PERFORM public._init_fork_baselines(f2, true);
  INSERT INTO fx VALUES ('F2vault', f2);
END $$;
SELECT pg_temp.expect('a fork set up by the backfill is marked backfilled; one set up when forking is not',
  (pg_temp.sync_of(pg_temp.fx('F2vault')) ->> 'backfilled')::boolean IS TRUE
  AND pg_temp.sync_of(pg_temp.fx('F')) ->> 'backfilled' IS NULL);
SELECT pg_temp.as_user('sara_kessler', format('SELECT public.apply_fork_sync(%L, ''{}''::jsonb, true)', pg_temp.fx('F2vault')));
SELECT pg_temp.expect('its first completed sync clears the mark', pg_temp.sync_of(pg_temp.fx('F2vault')) ->> 'backfilled' IS NULL);

-- A big fork: the last call of a sync stays well inside the 8 s statement timeout.
DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); sara uuid := pg_temp.uid('sara_kessler'); bo uuid; bf uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility, public_slug) VALUES ('big O', alex, 'public', 'sync-big-o') RETURNING id INTO bo;
  INSERT INTO public.vaults (name, user_id, visibility, public_slug) VALUES ('big F', sara, 'public', 'sync-big-f') RETURNING id INTO bf;
  INSERT INTO public.vault_forks (original_vault_id, forked_vault_id, forked_by) VALUES (bo, bf, sara);
  CREATE TEMP TABLE canons AS SELECT gen_random_uuid() AS id, g FROM generate_series(1, 3000) AS g;
  INSERT INTO public.publications (id, user_id, title) SELECT id, alex, 'big ' || g FROM canons;
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, created_by) SELECT bo, id, 'big ' || g, alex FROM canons;
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, created_by) SELECT bf, id, 'big ' || g, sara FROM canons;
  PERFORM public._init_fork_baselines(bf, false);
  INSERT INTO fx VALUES ('BF', bf);
END $$;
SET statement_timeout = '8s';
SELECT pg_temp.expect('the final call of a 3000-paper fork''s sync finishes under the timeout',
  NOT (pg_temp.as_user('sara_kessler', format('SELECT public.apply_fork_sync(%L, ''{}''::jsonb, true)', pg_temp.fx('BF'))) ? 'error'));
RESET statement_timeout;

ROLLBACK;
