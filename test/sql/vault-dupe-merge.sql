-- Merging two copies of a paper inside one vault: merge_vault_copies()
-- (supabase/migrations/20270109000000_merge_vault_copies.sql), against the local stack with
-- test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex's vault A holds k and d, copies of two library papers Ok and Od that are the same paper.
-- Vault B holds b, another copy of Od. sara is an editor of A, tom a viewer, marcus a stranger.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'sara_kessler', 'tom_becker', 'marcus_webb');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 4 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;
CREATE FUNCTION pg_temp.copy(p_vault uuid, p_title text, p_user uuid) RETURNS uuid LANGUAGE sql AS $$
  SELECT ((public.create_vault_publication_as(p_vault, jsonb_build_object('title', p_title, 'authors', '["Ann"]'::jsonb, 'year', 2020), '{}', p_user)) -> 'publication' ->> 'id')::uuid $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); sara uuid := pg_temp.uid('sara_kessler'); tom uuid := pg_temp.uid('tom_becker');
  a uuid; b uuid; c uuid; k uuid; d uuid; x uuid; ok uuid; od uuid; bc uuid; t1 uuid; t2 uuid; elsewhere uuid;
  k2 uuid; d2 uuid; ok2 uuid; od2 uuid; b2 uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('vmerge A', alex, 'protected') RETURNING id INTO a;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('vmerge B', alex, 'private') RETURNING id INTO b;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('vmerge C', alex, 'private') RETURNING id INTO c;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, shared_by, role) VALUES (a, sara, alex, 'editor'), (a, tom, alex, 'viewer');
  k := pg_temp.copy(a, 'Attention', alex);
  d := pg_temp.copy(a, 'Attention (dup)', alex);
  x := pg_temp.copy(a, 'Other', alex);
  elsewhere := pg_temp.copy(c, 'In another vault', alex);
  SELECT original_publication_id INTO ok FROM public.vault_publications WHERE id = k;
  SELECT original_publication_id INTO od FROM public.vault_publications WHERE id = d;
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, created_by) VALUES (b, od, 'Attention (dup)', alex) RETURNING id INTO bc;
  UPDATE public.vault_publications SET notes = 'kept notes', reading_state = 'skimmed', important = false WHERE id = k;
  UPDATE public.vault_publications SET notes = 'dropped notes', reading_state = 'read', important = true WHERE id = d;
  -- tags: one only d has (moves), one both have (stays once)
  INSERT INTO public.tags (user_id, name, vault_id) VALUES (alex, 'vm only-d', a) RETURNING id INTO t1;
  INSERT INTO public.tags (user_id, name, vault_id) VALUES (alex, 'vm both', a) RETURNING id INTO t2;
  INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (d, t1), (d, t2), (k, t2);
  -- links: x cites d (moves to k); k extends d (a link between the two: goes)
  INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by) VALUES (x, d, 'cites', alex), (k, d, 'extends', alex);
  -- a second pair for the "also in all_papers" case
  k2 := pg_temp.copy(a, 'Bert', alex);
  d2 := pg_temp.copy(a, 'Bert (dup)', alex);
  SELECT original_publication_id INTO ok2 FROM public.vault_publications WHERE id = k2;
  SELECT original_publication_id INTO od2 FROM public.vault_publications WHERE id = d2;
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, created_by) VALUES (b, od2, 'Bert (dup)', alex) RETURNING id INTO b2;
  INSERT INTO fx VALUES ('A', a), ('B', b), ('k', k), ('d', d), ('x', x), ('Ok', ok), ('Od', od), ('b', bc), ('t1', t1), ('t2', t2), ('elsewhere', elsewhere),
    ('k2', k2), ('d2', d2), ('Ok2', ok2), ('Od2', od2), ('b2', b2);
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
CREATE TEMP TABLE lastres (r jsonb);
GRANT ALL ON lastres TO authenticated;
CREATE FUNCTION pg_temp.merge(p_user text, p_plan jsonb) RETURNS void LANGUAGE sql AS $$
  DELETE FROM lastres;
  INSERT INTO lastres SELECT pg_temp.as_user(p_user, format('SELECT to_jsonb(public.merge_vault_copies(%L::jsonb))', p_plan)) $$;
CREATE FUNCTION pg_temp.last() RETURNS jsonb LANGUAGE sql AS $$ SELECT r FROM lastres $$;
CREATE FUNCTION pg_temp.plan(p_keep text, p_drop text, p_library jsonb DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'vault_id', pg_temp.fx('A'), 'keep_copy_id', pg_temp.fx(p_keep), 'drop_copy_id', pg_temp.fx(p_drop),
    'copy_patch', jsonb_build_object('doi', '10.9/merged', 'notes', 'not a bibliographic field'),
    'library', p_library)) $$;

-- Who may merge: the vault's owner and editors, not a viewer or a stranger.
SELECT pg_temp.merge('tom_becker', pg_temp.plan('k', 'd'));
SELECT pg_temp.expect('a viewer can''t merge copies, and nothing changes',
  pg_temp.last() ? 'error' AND EXISTS (SELECT 1 FROM public.vault_publications WHERE id = pg_temp.fx('d')));
SELECT pg_temp.merge('marcus_webb', pg_temp.plan('k', 'd'));
SELECT pg_temp.expect('a stranger can''t merge copies',
  pg_temp.last() ? 'error' AND EXISTS (SELECT 1 FROM public.vault_publications WHERE id = pg_temp.fx('d')));

-- Two copies from different vaults: refused.
SELECT pg_temp.merge('alex_chen', jsonb_build_object('vault_id', pg_temp.fx('A'), 'keep_copy_id', pg_temp.fx('k'), 'drop_copy_id', pg_temp.fx('elsewhere')));
SELECT pg_temp.expect('copies from two vaults are refused', pg_temp.last() ->> 'error' LIKE '%same vault%');

-- An editor merges, in the vault only.
SELECT pg_temp.merge('sara_kessler', pg_temp.plan('k', 'd'));
SELECT pg_temp.expect('an editor merges copies in the vault: ' || COALESCE(pg_temp.last() ->> 'error', 'ok'), NOT (pg_temp.last() ? 'error'));
SELECT pg_temp.expect('the dropped copy is gone', NOT EXISTS (SELECT 1 FROM public.vault_publications WHERE id = pg_temp.fx('d')));
SELECT pg_temp.expect('the kept copy takes the chosen details (only bibliographic fields)',
  (SELECT doi = '10.9/merged' FROM public.vault_publications WHERE id = pg_temp.fx('k')));
SELECT pg_temp.expect('notes: both, the kept copy''s first',
  (SELECT notes FROM public.vault_publications WHERE id = pg_temp.fx('k')) = E'kept notes\n\n---\n\ndropped notes');
SELECT pg_temp.expect('star: starred if either was', (SELECT important FROM public.vault_publications WHERE id = pg_temp.fx('k')));
SELECT pg_temp.expect('reading state: the furthest along', (SELECT reading_state FROM public.vault_publications WHERE id = pg_temp.fx('k')) = 'read');
SELECT pg_temp.expect('tags: both copies'', each once',
  (SELECT count(*) FROM public.publication_tags WHERE vault_publication_id = pg_temp.fx('k') AND tag_id = pg_temp.fx('t1')) = 1
  AND (SELECT count(*) FROM public.publication_tags WHERE vault_publication_id = pg_temp.fx('k') AND tag_id = pg_temp.fx('t2')) = 1);
SELECT pg_temp.expect('links move to the kept copy; a link between the two goes',
  EXISTS (SELECT 1 FROM public.publication_relations WHERE publication_id = pg_temp.fx('x') AND related_publication_id = pg_temp.fx('k'))
  AND NOT EXISTS (SELECT 1 FROM public.publication_relations WHERE publication_id = pg_temp.fx('k') AND related_publication_id = pg_temp.fx('k')));
SELECT pg_temp.expect('the library and the other vault are untouched (no "also in all_papers")',
  EXISTS (SELECT 1 FROM public.publications WHERE id = pg_temp.fx('Od'))
  AND (SELECT original_publication_id FROM public.vault_publications WHERE id = pg_temp.fx('b')) = pg_temp.fx('Od'));

-- A merge that can't finish changes nothing: a library plan with a paper alex doesn't own.
SELECT pg_temp.merge('sara_kessler', pg_temp.plan('k2', 'd2', jsonb_build_object(
  'survivor_id', pg_temp.fx('Ok2'), 'loser_id', pg_temp.fx('Od2'), 'survivor_patch', '{}'::jsonb,
  'repoint_copy_ids', jsonb_build_array(pg_temp.fx('b2')), 'delete_copy_ids', '[]'::jsonb, 'dropped_copy_replacements', '[]'::jsonb)));
SELECT pg_temp.expect('also merging in all_papers needs your own library papers; failing, the vault merge rolls back too',
  pg_temp.last() ? 'error' AND EXISTS (SELECT 1 FROM public.vault_publications WHERE id = pg_temp.fx('d2')));

-- The owner merges with "also in all_papers": the library papers merge, other vaults follow.
SELECT pg_temp.merge('alex_chen', pg_temp.plan('k2', 'd2', jsonb_build_object(
  'survivor_id', pg_temp.fx('Ok2'), 'loser_id', pg_temp.fx('Od2'), 'survivor_patch', '{}'::jsonb,
  'repoint_copy_ids', jsonb_build_array(pg_temp.fx('b2')), 'delete_copy_ids', '[]'::jsonb, 'dropped_copy_replacements', '[]'::jsonb)));
SELECT pg_temp.expect('the owner merges in the vault and in all_papers: ' || COALESCE(pg_temp.last() ->> 'error', 'ok'), NOT (pg_temp.last() ? 'error'));
SELECT pg_temp.expect('the vault copies are one', NOT EXISTS (SELECT 1 FROM public.vault_publications WHERE id = pg_temp.fx('d2')));
SELECT pg_temp.expect('the library duplicate is gone', NOT EXISTS (SELECT 1 FROM public.publications WHERE id = pg_temp.fx('Od2')));
SELECT pg_temp.expect('the other vault''s copy follows the kept library paper',
  (SELECT original_publication_id FROM public.vault_publications WHERE id = pg_temp.fx('b2')) = pg_temp.fx('Ok2'));

-- Stored pdfs. Only the dropped copy has one: it carries over (above). Both have one: the kept
-- copy's stays unless the plan says take_drop_pdf (the person picked the other in the dialog).
DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); k3 uuid; d3 uuid; k4 uuid; d4 uuid;
BEGIN
  k3 := pg_temp.copy(pg_temp.fx('A'), 'Pdf pair one', alex); d3 := pg_temp.copy(pg_temp.fx('A'), 'Pdf pair one (dup)', alex);
  k4 := pg_temp.copy(pg_temp.fx('A'), 'Pdf pair two', alex); d4 := pg_temp.copy(pg_temp.fx('A'), 'Pdf pair two (dup)', alex);
  INSERT INTO public.publication_pdf_assets (user_id, vault_publication_id, storage_provider, stored_pdf_url, status) VALUES
    (alex, k3, 'google_drive', 'https://drive.example/k3.pdf', 'stored'), (alex, d3, 'google_drive', 'https://drive.example/d3.pdf', 'stored'),
    (alex, k4, 'google_drive', 'https://drive.example/k4.pdf', 'stored'), (alex, d4, 'google_drive', 'https://drive.example/d4.pdf', 'stored');
  INSERT INTO fx VALUES ('k3', k3), ('d3', d3), ('k4', k4), ('d4', d4);
END $$;
SELECT pg_temp.merge('alex_chen', pg_temp.plan('k3', 'd3'));
SELECT pg_temp.expect('both had a pdf, no choice sent: the kept copy keeps its own: ' || COALESCE(pg_temp.last() ->> 'error', 'ok'),
  NOT (pg_temp.last() ? 'error')
  AND (SELECT array_agg(stored_pdf_url) FROM public.publication_pdf_assets WHERE vault_publication_id = pg_temp.fx('k3')) = ARRAY['https://drive.example/k3.pdf']);
SELECT pg_temp.merge('alex_chen', pg_temp.plan('k4', 'd4') || '{"take_drop_pdf": true}'::jsonb);
SELECT pg_temp.expect('both had a pdf, the dropped copy''s picked: the kept copy now has that one, and only that one: ' || COALESCE(pg_temp.last() ->> 'error', 'ok'),
  NOT (pg_temp.last() ? 'error')
  AND (SELECT array_agg(stored_pdf_url) FROM public.publication_pdf_assets WHERE vault_publication_id = pg_temp.fx('k4')) = ARRAY['https://drive.example/d4.pdf']);

ROLLBACK;
