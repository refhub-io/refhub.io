-- Merging duplicate papers in one transaction: merge_duplicate_papers()
-- (supabase/migrations/20270102000000_merge_duplicate_papers.sql), against the local stack with
-- test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex has two records of the same paper: S (kept) and L (the duplicate). Vault A holds a copy of
-- each (sA, lA), vault B a copy of L (lB). X is another paper in A. tom is a stranger.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 2 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;
CREATE FUNCTION pg_temp.copy(p_vault uuid, p_title text, p_user uuid) RETURNS uuid LANGUAGE sql AS $$
  SELECT ((public.create_vault_publication_as(p_vault, jsonb_build_object('title', p_title, 'authors', '["Ann"]'::jsonb, 'year', 2020), '{}', p_user)) -> 'publication' ->> 'id')::uuid $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); tom uuid := pg_temp.uid('tom_becker');
  a uuid; b uuid; t uuid; sa uuid; la uuid; lb uuid; x uuid; s uuid; l uuid; tagged uuid; tagboth uuid; tv uuid; tc uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('merge A', alex, 'private') RETURNING id INTO a;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('merge B', alex, 'private') RETURNING id INTO b;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('merge T', tom, 'private') RETURNING id INTO tv;
  sa := pg_temp.copy(a, 'Kept Paper', alex);
  la := pg_temp.copy(a, 'Kept paper (dup)', alex);
  x := pg_temp.copy(a, 'Other Paper', alex);
  SELECT original_publication_id INTO s FROM public.vault_publications WHERE id = sa;
  SELECT original_publication_id INTO l FROM public.vault_publications WHERE id = la;
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, created_by) VALUES (b, l, 'Kept paper (dup)', alex) RETURNING id INTO lb;
  tc := pg_temp.copy(tv, 'Toms Paper', tom);
  -- links: X cites lA (should move to sA); sA cites lA (would be a self-link: dropped)
  INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by) VALUES (x, la, 'cites', alex), (sa, la, 'extends', alex);
  -- tags on the records: one only L has (moves), one both have (the duplicate's is dropped)
  INSERT INTO public.tags (user_id, name) VALUES (alex, 'merge only-l') RETURNING id INTO tagged;
  INSERT INTO public.tags (user_id, name) VALUES (alex, 'merge both') RETURNING id INTO tagboth;
  INSERT INTO public.publication_tags (publication_id, tag_id) VALUES (l, tagged), (l, tagboth), (s, tagboth);
  -- L's stored pdf moves to S
  INSERT INTO public.publication_pdf_assets (user_id, publication_id, storage_provider, stored_pdf_url, status) VALUES (alex, l, 'google_drive', 'https://drive.example/l.pdf', 'stored');
  INSERT INTO fx VALUES ('A', a), ('B', b), ('sA', sa), ('lA', la), ('lB', lb), ('X', x), ('S', s), ('L', l), ('only', tagged), ('both', tagboth), ('tomcopy', tc);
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
  INSERT INTO lastres SELECT pg_temp.as_user(p_user, format('SELECT to_jsonb(public.merge_duplicate_papers(%L::jsonb))', p_plan)) $$;
CREATE FUNCTION pg_temp.last() RETURNS jsonb LANGUAGE sql AS $$ SELECT r FROM lastres $$;
CREATE FUNCTION pg_temp.plan(p_extra_delete uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'survivor_id', pg_temp.fx('S'), 'loser_id', pg_temp.fx('L'),
    'survivor_patch', jsonb_build_object('doi', '10.1/merged', 'notes', 'not a bibliographic field'),
    'repoint_copy_ids', jsonb_build_array(pg_temp.fx('lB')),
    'delete_copy_ids', jsonb_build_array(pg_temp.fx('lA')) || CASE WHEN p_extra_delete IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(p_extra_delete) END,
    'dropped_copy_replacements', jsonb_build_array(jsonb_build_object('dropped_copy_id', pg_temp.fx('lA'), 'kept_copy_id', pg_temp.fx('sA')))) $$;

-- A merge that fails part way changes nothing: tom's copy can't be deleted by alex.
SELECT pg_temp.merge('alex_chen', pg_temp.plan(pg_temp.fx('tomcopy')));
SELECT pg_temp.expect('a merge that can''t finish raises and leaves everything as it was',
  pg_temp.last() ? 'error'
  AND (SELECT doi IS NULL FROM public.publications WHERE id = pg_temp.fx('S'))
  AND EXISTS (SELECT 1 FROM public.publications WHERE id = pg_temp.fx('L'))
  AND EXISTS (SELECT 1 FROM public.vault_publications WHERE id = pg_temp.fx('lA'))
  AND EXISTS (SELECT 1 FROM public.publication_relations WHERE publication_id = pg_temp.fx('X') AND related_publication_id = pg_temp.fx('lA'))
  AND (SELECT original_publication_id FROM public.vault_publications WHERE id = pg_temp.fx('lB')) = pg_temp.fx('L'));

SELECT pg_temp.merge('tom_becker', pg_temp.plan());
SELECT pg_temp.expect('a stranger can''t merge alex''s papers, and nothing changes',
  pg_temp.last() ? 'error' AND EXISTS (SELECT 1 FROM public.publications WHERE id = pg_temp.fx('L')));

SELECT pg_temp.merge('alex_chen', '{"survivor_id": null}'::jsonb);
SELECT pg_temp.expect('a plan without both papers is refused', pg_temp.last() ? 'error');

-- The merge.
SELECT pg_temp.merge('alex_chen', pg_temp.plan());
SELECT pg_temp.expect('the merge goes through',
  NOT (pg_temp.last() ? 'error'));
SELECT pg_temp.expect('the kept paper takes the chosen bibliographic fields, and nothing else from the patch',
  (SELECT doi FROM public.publications WHERE id = pg_temp.fx('S')) = '10.1/merged');
SELECT pg_temp.expect('the duplicate is gone, and its copy in B now follows the kept paper',
  NOT EXISTS (SELECT 1 FROM public.publications WHERE id = pg_temp.fx('L'))
  AND (SELECT original_publication_id FROM public.vault_publications WHERE id = pg_temp.fx('lB')) = pg_temp.fx('S'));
SELECT pg_temp.expect('the dropped copy in A is gone; X''s link moved to the kept copy; the would-be self-link went',
  NOT EXISTS (SELECT 1 FROM public.vault_publications WHERE id = pg_temp.fx('lA'))
  AND EXISTS (SELECT 1 FROM public.publication_relations WHERE publication_id = pg_temp.fx('X') AND related_publication_id = pg_temp.fx('sA') AND relation_type = 'cites')
  AND NOT EXISTS (SELECT 1 FROM public.publication_relations WHERE publication_id = pg_temp.fx('sA') AND related_publication_id = pg_temp.fx('sA')));
SELECT pg_temp.expect('a tag only the duplicate had moves to the kept paper, and one both had is kept once',
  EXISTS (SELECT 1 FROM public.publication_tags WHERE publication_id = pg_temp.fx('S') AND tag_id = pg_temp.fx('only'))
  AND (SELECT count(*) FROM public.publication_tags WHERE publication_id = pg_temp.fx('S') AND tag_id = pg_temp.fx('both')) = 1);
SELECT pg_temp.expect('the duplicate''s stored pdf now belongs to the kept paper',
  EXISTS (SELECT 1 FROM public.publication_pdf_assets WHERE publication_id = pg_temp.fx('S') AND stored_pdf_url = 'https://drive.example/l.pdf'));

-- Both papers have a stored pdf, and the person picked the duplicate's (take_loser_pdf): the kept
-- paper ends up with that one. Without the flag the kept paper's own stays (the rule before).
DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); c uuid; s2 uuid; l2 uuid; s3 uuid; l3 uuid;
BEGIN
  -- each paper's copy in B (a vault of its own, so the repointed copy doesn't meet the kept one)
  c := pg_temp.copy(pg_temp.fx('B'), 'Pdf paper', alex);         SELECT original_publication_id INTO s2 FROM public.vault_publications WHERE id = c;
  c := pg_temp.copy(pg_temp.fx('A'), 'Pdf paper (dup)', alex);   SELECT original_publication_id INTO l2 FROM public.vault_publications WHERE id = c;
  c := pg_temp.copy(pg_temp.fx('B'), 'Pdf paper 3', alex);       SELECT original_publication_id INTO s3 FROM public.vault_publications WHERE id = c;
  c := pg_temp.copy(pg_temp.fx('A'), 'Pdf paper 3 (dup)', alex); SELECT original_publication_id INTO l3 FROM public.vault_publications WHERE id = c;
  INSERT INTO public.publication_pdf_assets (user_id, publication_id, storage_provider, stored_pdf_url, status) VALUES
    (alex, s2, 'google_drive', 'https://drive.example/s2.pdf', 'stored'), (alex, l2, 'google_drive', 'https://drive.example/l2.pdf', 'stored'),
    (alex, s3, 'google_drive', 'https://drive.example/s3.pdf', 'stored'), (alex, l3, 'google_drive', 'https://drive.example/l3.pdf', 'stored');
  INSERT INTO fx VALUES ('S2', s2), ('L2', l2), ('S3', s3), ('L3', l3);
END $$;
CREATE FUNCTION pg_temp.pdfplan(p_s text, p_l text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('survivor_id', pg_temp.fx(p_s), 'loser_id', pg_temp.fx(p_l), 'survivor_patch', '{}'::jsonb,
    'repoint_copy_ids', (SELECT jsonb_agg(id) FROM public.vault_publications WHERE original_publication_id = pg_temp.fx(p_l)),
    'delete_copy_ids', '[]'::jsonb, 'dropped_copy_replacements', '[]'::jsonb) $$;
SELECT pg_temp.merge('alex_chen', pg_temp.pdfplan('S2', 'L2') || '{"take_loser_pdf": true}'::jsonb);
SELECT pg_temp.expect('both had a pdf, the duplicate''s picked: the kept paper now has that one only: ' || COALESCE(pg_temp.last() ->> 'error', 'ok'),
  NOT (pg_temp.last() ? 'error')
  AND (SELECT array_agg(stored_pdf_url) FROM public.publication_pdf_assets WHERE publication_id = pg_temp.fx('S2')) = ARRAY['https://drive.example/l2.pdf']);
SELECT pg_temp.merge('alex_chen', pg_temp.pdfplan('S3', 'L3'));
SELECT pg_temp.expect('both had a pdf, no choice sent: the kept paper keeps its own: ' || COALESCE(pg_temp.last() ->> 'error', 'ok'),
  NOT (pg_temp.last() ? 'error')
  AND (SELECT array_agg(stored_pdf_url) FROM public.publication_pdf_assets WHERE publication_id = pg_temp.fx('S3')) = ARRAY['https://drive.example/s3.pdf']);

ROLLBACK;
