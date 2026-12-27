-- set_paper_tags, tag_papers and arrange_sections (refhub-io/.netlify#102): each write is one
-- transaction, checks the caller, and does exactly what it says or nothing. Against the local stack
-- with test/seed.sh's users; run with test/sql/run.sh. Everything rolls back.
--
-- alex owns a private vault P (papers A, B, C; tags T1 "Survey", T2 "Method"), shared with lin
-- (editor) and marcus (viewer); sara is a stranger. X is a copy in another of alex's vaults, L a
-- library paper of alex's, ST a tag in a vault of sara's.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'lin_zhou', 'marcus_webb', 'sara_kessler');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 4 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;

CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); sara uuid := pg_temp.uid('sara_kessler'); p uuid; q uuid; s uuid; id uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test P', alex, 'private') RETURNING vaults.id INTO p;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test Q', alex, 'private') RETURNING vaults.id INTO q;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test S', sara, 'private') RETURNING vaults.id INTO s;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, role, shared_by)
  VALUES (p, pg_temp.uid('lin_zhou'), 'editor', alex), (p, pg_temp.uid('marcus_webb'), 'viewer', alex);
  INSERT INTO fx VALUES ('P', p), ('Q', q);
  INSERT INTO public.vault_publications (vault_id, title, created_by) VALUES (p, 'paper A', alex) RETURNING vault_publications.id INTO id; INSERT INTO fx VALUES ('A', id);
  INSERT INTO public.vault_publications (vault_id, title, created_by) VALUES (p, 'paper B', alex) RETURNING vault_publications.id INTO id; INSERT INTO fx VALUES ('B', id);
  INSERT INTO public.vault_publications (vault_id, title, created_by) VALUES (p, 'paper C', alex) RETURNING vault_publications.id INTO id; INSERT INTO fx VALUES ('C', id);
  INSERT INTO public.vault_publications (vault_id, title, created_by) VALUES (q, 'paper X', alex) RETURNING vault_publications.id INTO id; INSERT INTO fx VALUES ('X', id);
  INSERT INTO public.publications (user_id, title) VALUES (alex, 'library L') RETURNING publications.id INTO id; INSERT INTO fx VALUES ('L', id);
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (alex, p, 'Survey') RETURNING tags.id INTO id; INSERT INTO fx VALUES ('T1', id);
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (alex, p, 'Method') RETURNING tags.id INTO id; INSERT INTO fx VALUES ('T2', id);
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (alex, q, 'Other vault') RETURNING tags.id INTO id; INSERT INTO fx VALUES ('TQ', id);
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (sara, s, 'Sara''s') RETURNING tags.id INTO id; INSERT INTO fx VALUES ('ST', id);
  INSERT INTO public.tags (user_id, vault_id, name) VALUES (alex, NULL, 'mine') RETURNING tags.id INTO id; INSERT INTO fx VALUES ('TL', id);
END $$;
GRANT SELECT ON fx, who TO authenticated, anon;

-- Runs p_sql as p_user: the first column of its result as text, or 'error <SQLSTATE>'.
CREATE FUNCTION pg_temp.as_user(p_user text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    EXECUTE p_sql INTO v;
  EXCEPTION WHEN OTHERS THEN
    EXECUTE 'RESET ROLE';
    RETURN 'error ' || SQLSTATE;
  END;
  EXECUTE 'RESET ROLE';
  RETURN coalesce(v, 'null');
END $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
-- A paper's tag names, sorted, comma-separated.
CREATE FUNCTION pg_temp.tags_of(n text) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(t.name, ',' ORDER BY t.name), '')
  FROM public.publication_tags AS pt JOIN public.tags AS t ON t.id = pt.tag_id
  WHERE pt.vault_publication_id = pg_temp.fx(n) OR pt.publication_id = pg_temp.fx(n) $$;
CREATE FUNCTION pg_temp.set_tags(p_user text, n text, tags text[]) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_user, format('SELECT public.set_paper_tags(p_vault_publication_id => %L, p_tag_ids => %L)::text',
    pg_temp.fx(n), ARRAY(SELECT pg_temp.fx(t) FROM unnest(tags) AS t))) $$;
CREATE FUNCTION pg_temp.ids(names text[]) RETURNS uuid[] LANGUAGE sql AS $$ SELECT ARRAY(SELECT pg_temp.fx(n) FROM unnest(names) AS n) $$;
CREATE FUNCTION pg_temp.tag(p_user text, items text[], p_add text[] DEFAULT '{}', p_names text[] DEFAULT '{}', p_remove text[] DEFAULT '{}') RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_user, format('SELECT public.tag_papers(%L, %L, %L, %L, %L)::text',
    pg_temp.fx('P'), pg_temp.ids(items), pg_temp.ids(p_add), p_names, pg_temp.ids(p_remove))) $$;

-- ─── set_paper_tags ──────────────────────────────────────────────────────────
SELECT pg_temp.set_tags('alex_chen', 'A', ARRAY['T1', 'T2']);
SELECT pg_temp.expect('set_paper_tags gives a paper exactly these tags', pg_temp.tags_of('A') = 'Method,Survey');
SELECT pg_temp.expect('setting fewer removes the rest, and returns the tags it ends with',
  pg_temp.set_tags('alex_chen', 'A', ARRAY['T2']) = format('{%s}', pg_temp.fx('T2')) AND pg_temp.tags_of('A') = 'Method');
SELECT pg_temp.expect('an editor can set a paper''s tags', pg_temp.set_tags('lin_zhou', 'B', ARRAY['T1']) <> 'error 42501' AND pg_temp.tags_of('B') = 'Survey');
SELECT pg_temp.expect('a viewer and a stranger can''t, and nothing changes',
  pg_temp.set_tags('marcus_webb', 'A', ARRAY['T1']) = 'error 42501' AND pg_temp.set_tags('sara_kessler', 'A', '{}') = 'error 42501' AND pg_temp.tags_of('A') = 'Method');
SELECT pg_temp.expect('a tag from another vault is refused, and the paper keeps its tags',
  pg_temp.set_tags('alex_chen', 'A', ARRAY['T1', 'TQ']) = 'error 22023' AND pg_temp.tags_of('A') = 'Method');
SELECT pg_temp.expect('both paper ids, or neither, is refused',
  pg_temp.as_user('alex_chen', format('SELECT public.set_paper_tags(%L, %L, %L)::text', pg_temp.fx('A'), pg_temp.fx('L'), '{}'::uuid[])) = 'error 22023'
  AND pg_temp.as_user('alex_chen', 'SELECT public.set_paper_tags(NULL, NULL, ''{}'')::text') = 'error 22023');
SELECT pg_temp.expect('a library paper takes its owner''s own tag, not one from a vault they can''t edit',
  pg_temp.as_user('alex_chen', format('SELECT public.set_paper_tags(p_publication_id => %L, p_tag_ids => %L)::text', pg_temp.fx('L'), pg_temp.ids(ARRAY['TL']))) <> 'error 22023'
  AND pg_temp.tags_of('L') = 'mine'
  AND pg_temp.as_user('alex_chen', format('SELECT public.set_paper_tags(p_publication_id => %L, p_tag_ids => %L)::text', pg_temp.fx('L'), pg_temp.ids(ARRAY['ST']))) = 'error 22023'
  AND pg_temp.tags_of('L') = 'mine');

-- ─── tag_papers ──────────────────────────────────────────────────────────────
-- A has Method, B has Survey, C none.
SELECT pg_temp.expect('adding a tag one paper already has still adds it to the others (the attach bug)',
  (pg_temp.tag('alex_chen', ARRAY['A', 'B'], ARRAY['T1'])::jsonb ->> 'links_added')::int = 1
  AND pg_temp.tags_of('A') = 'Method,Survey' AND pg_temp.tags_of('B') = 'Survey');
CREATE TEMP TABLE named AS SELECT pg_temp.tag('lin_zhou', ARRAY['C'], '{}', ARRAY[' survey ', 'new topic', 'New Topic'])::jsonb AS r;
SELECT pg_temp.expect('names match the vault''s tags in any case and spacing; a missing one is made once, in the vault, by the caller',
  (SELECT r -> 'created' FROM named) = jsonb_build_array(jsonb_build_object('id', (SELECT id FROM public.tags WHERE vault_id = pg_temp.fx('P') AND name = 'new topic'), 'name', 'new topic'))
  AND pg_temp.tags_of('C') = 'new topic,Survey'
  AND (SELECT count(*) FROM public.tags WHERE vault_id = pg_temp.fx('P')) = 3
  AND (SELECT user_id FROM public.tags WHERE vault_id = pg_temp.fx('P') AND name = 'new topic') = pg_temp.uid('lin_zhou'));
SELECT pg_temp.expect('removing counts only the links that were there',
  (pg_temp.tag('alex_chen', ARRAY['A', 'B', 'C'], p_remove => ARRAY['T1'])::jsonb ->> 'links_removed')::int = 3
  AND pg_temp.tags_of('A') = 'Method' AND pg_temp.tags_of('B') = '' AND pg_temp.tags_of('C') = 'new topic');
SELECT pg_temp.expect('a paper from another vault fails the whole call: no links and no new tag',
  pg_temp.tag('alex_chen', ARRAY['A', 'X'], ARRAY['T1'], ARRAY['never made']) = 'error P0002'
  AND pg_temp.tags_of('A') = 'Method' AND NOT EXISTS (SELECT 1 FROM public.tags WHERE name = 'never made'));
SELECT pg_temp.expect('the same paper twice, more than 50 papers, or more than 10 tags to add is refused',
  pg_temp.tag('alex_chen', ARRAY['A', 'A'], ARRAY['T1']) = 'error 22023'
  AND pg_temp.as_user('alex_chen', format('SELECT public.tag_papers(%L, %L, %L)::text', pg_temp.fx('P'), ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 51)), pg_temp.ids(ARRAY['T1']))) = 'error 22023'
  AND pg_temp.tag('alex_chen', ARRAY['A'], ARRAY['T1'], ARRAY['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']) = 'error 22023');
SELECT pg_temp.expect('a tag from another vault is refused',
  pg_temp.tag('alex_chen', ARRAY['A'], ARRAY['TQ']) = 'error 22023' AND pg_temp.tags_of('A') = 'Method');
SELECT pg_temp.expect('a viewer and a stranger can''t tag papers',
  pg_temp.tag('marcus_webb', ARRAY['A'], ARRAY['T1']) = 'error 42501' AND pg_temp.tag('sara_kessler', ARRAY['A'], ARRAY['T1']) = 'error 42501'
  AND pg_temp.tags_of('A') = 'Method');

ROLLBACK;
