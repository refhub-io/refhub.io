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
-- Runs p_sql as p_user and returns the error's message, or 'ok'.
CREATE FUNCTION pg_temp.message_as(p_user text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    EXECUTE 'RESET ROLE';
    RETURN SQLERRM;
  END;
  EXECUTE 'RESET ROLE';
  RETURN 'ok';
END $$;
-- Whether this session holds the advisory lock the write functions take for a key.
CREATE FUNCTION pg_temp.holds_lock(p_key text) RETURNS boolean LANGUAGE sql AS $$
  SELECT EXISTS (SELECT 1 FROM pg_locks AS l
    WHERE l.locktype = 'advisory' AND l.pid = pg_backend_pid() AND l.granted
      AND ((l.classid::bigint << 32) | l.objid::bigint) = hashtextextended(p_key, 0)) $$;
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

SELECT pg_temp.expect('removing a tag that isn''t the vault''s (a personal tag, or one deleted since) removes it or nothing, without an error',
  (pg_temp.tag('alex_chen', ARRAY['A'], p_remove => ARRAY['TL'])::jsonb ->> 'links_removed')::int = 0
  AND pg_temp.as_user('alex_chen', format('SELECT public.tag_papers(%L, %L, %L, %L, %L)::text', pg_temp.fx('P'), pg_temp.ids(ARRAY['A']), '{}'::uuid[], '{}'::text[], ARRAY[gen_random_uuid()])) NOT LIKE 'error%'
  AND pg_temp.tags_of('A') = 'Method');

-- ─── arrange_sections ────────────────────────────────────────────────────────
-- S1 holds A and B, S2 holds C, S3 is empty; QS is a section of vault Q.
DO $$
DECLARE sid uuid;
BEGIN
  INSERT INTO public.vault_sections (vault_id, name, position) VALUES (pg_temp.fx('P'), 'S1', 0) RETURNING vault_sections.id INTO sid; INSERT INTO fx VALUES ('S1', sid);
  INSERT INTO public.vault_sections (vault_id, name, position) VALUES (pg_temp.fx('P'), 'S2', 1) RETURNING vault_sections.id INTO sid; INSERT INTO fx VALUES ('S2', sid);
  INSERT INTO public.vault_sections (vault_id, name, position) VALUES (pg_temp.fx('P'), 'S3', 2) RETURNING vault_sections.id INTO sid; INSERT INTO fx VALUES ('S3', sid);
  INSERT INTO public.vault_sections (vault_id, name, position) VALUES (pg_temp.fx('Q'), 'QS', 0) RETURNING vault_sections.id INTO sid; INSERT INTO fx VALUES ('QS', sid);
  -- Filing papers is the owner's (the section trigger asks who is acting).
  PERFORM set_config('request.jwt.claim.sub', pg_temp.uid('alex_chen')::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('alex_chen'), 'role', 'authenticated')::text, true);
  UPDATE public.vault_publications SET section_id = pg_temp.fx('S1'), section_position = 0 WHERE id = pg_temp.fx('A');
  UPDATE public.vault_publications SET section_id = pg_temp.fx('S1'), section_position = 1 WHERE id = pg_temp.fx('B');
  UPDATE public.vault_publications SET section_id = pg_temp.fx('S2'), section_position = 0 WHERE id = pg_temp.fx('C');
END $$;
-- The vault's sections in order, each with its papers in order: "S1[A,B] S2[C] S3[]".
CREATE FUNCTION pg_temp.layout() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(s.name || '[' || coalesce((
    SELECT string_agg(replace(vp.title, 'paper ', ''), ',' ORDER BY vp.section_position, vp.title)
    FROM public.vault_publications AS vp WHERE vp.section_id = s.id), '') || ']', ' ' ORDER BY s.position, s.name)
  FROM public.vault_sections AS s WHERE s.vault_id = pg_temp.fx('P') $$;
-- p_sections as jsonb, with fixture names in "section_id" and "item_ids" swapped for their ids.
CREATE FUNCTION pg_temp.sections(spec jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT coalesce(jsonb_agg(
    (x - 'section_id' - 'item_ids')
    || CASE WHEN x ? 'section_id' THEN jsonb_build_object('section_id', pg_temp.fx(x ->> 'section_id')) ELSE '{}' END
    || CASE WHEN x ? 'item_ids' THEN jsonb_build_object('item_ids', (SELECT coalesce(jsonb_agg(pg_temp.fx(i)), '[]') FROM jsonb_array_elements_text(x -> 'item_ids') AS i)) ELSE '{}' END
    ORDER BY ord), '[]')
  FROM jsonb_array_elements(spec) WITH ORDINALITY AS e(x, ord) $$;
CREATE FUNCTION pg_temp.arrange(p_user text, spec jsonb, p_remove text[] DEFAULT '{}') RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_user, format('SELECT public.arrange_sections(%L, %L, %L)::text', pg_temp.fx('P'), pg_temp.sections(spec), pg_temp.ids(p_remove))) $$;

SELECT pg_temp.expect('the starting layout', pg_temp.layout() = 'S1[A,B] S2[C] S3[]');
SELECT pg_temp.expect('an editor can''t arrange sections, and nothing changes',
  pg_temp.arrange('lin_zhou', '[{"section_id": "S1", "name": "x", "item_ids": []}]') = 'error 42501' AND pg_temp.layout() = 'S1[A,B] S2[C] S3[]');
SELECT pg_temp.expect('a section both kept and removed, or a paper in two sections, is refused',
  pg_temp.arrange('alex_chen', '[{"section_id": "S1", "name": "S1"}]', ARRAY['S1']) = 'error 22023'
  AND pg_temp.arrange('alex_chen', '[{"name": "a", "item_ids": ["A"]}, {"name": "b", "item_ids": ["A"]}]') = 'error 22023');
SELECT pg_temp.expect('a section from another vault is refused',
  pg_temp.arrange('alex_chen', '[{"section_id": "QS", "name": "QS"}]') = 'error P0002');
SELECT pg_temp.expect('a paper not in the vault, in the last section, fails the whole call',
  pg_temp.arrange('alex_chen', '[{"section_id": "S1", "name": "renamed", "item_ids": ["B"]}, {"name": "new", "item_ids": ["X"]}]') = 'error P0002'
  AND pg_temp.layout() = 'S1[A,B] S2[C] S3[]');
CREATE TEMP TABLE arranged AS SELECT pg_temp.arrange('alex_chen',
  '[{"name": "new", "item_ids": ["C"]}, {"section_id": "S1", "name": "renamed", "item_ids": ["A"]}]', ARRAY['S3'])::jsonb AS r;
SELECT pg_temp.expect('sections are made, renamed and ordered; listed papers filed in order; unlisted ones leave; removed ones go; unmentioned ones follow',
  pg_temp.layout() = 'new[C] renamed[A] S2[]'
  AND (SELECT section_id FROM public.vault_publications WHERE id = pg_temp.fx('B')) IS NULL
  AND (SELECT (r ->> 'placed')::int = 2 AND (r ->> 'emptied')::int = 1 AND (r ->> 'removed')::int = 1
             AND r -> 'section_ids' -> 1 = to_jsonb(pg_temp.fx('S1')) FROM arranged));
SELECT pg_temp.arrange('alex_chen', '[{"section_id": "S2", "name": "S2"}, {"section_id": "S1", "name": "renamed"}]');
SELECT pg_temp.expect('a section listed without papers keeps the ones it has (a plain reorder)', pg_temp.layout() = 'S2[] renamed[A] new[C]');

-- Input of the wrong shape is refused as bad input (22023), never a raw cast error or quietly kept.
SELECT pg_temp.expect('ids that aren''t uuids are refused as bad input',
  pg_temp.arrange('alex_chen', '[{"name": "x"}]') <> 'error 22023'
  AND pg_temp.as_user('alex_chen', format('SELECT public.arrange_sections(%L, %L)::text', pg_temp.fx('P'), '[{"section_id": "not-a-uuid", "name": "x"}]')) = 'error 22023'
  AND pg_temp.as_user('alex_chen', format('SELECT public.arrange_sections(%L, %L)::text', pg_temp.fx('P'), '[{"name": "x", "item_ids": ["nope"]}]')) = 'error 22023');
SELECT pg_temp.expect('fields of the wrong type are refused, and nothing changes',
  pg_temp.as_user('alex_chen', format('SELECT public.arrange_sections(%L, %L)::text', pg_temp.fx('P'), '[{"section_id": "' || pg_temp.fx('S2') || '", "name": "S2", "item_ids": "abc"}]')) = 'error 22023'
  AND pg_temp.as_user('alex_chen', format('SELECT public.arrange_sections(%L, %L)::text', pg_temp.fx('P'), '[{"name": {"a": 1}}]')) = 'error 22023'
  AND pg_temp.as_user('alex_chen', format('SELECT public.arrange_sections(%L, %L)::text', pg_temp.fx('P'), '[{"name": "x", "description": 5}]')) = 'error 22023'
  AND pg_temp.as_user('alex_chen', format('SELECT public.arrange_sections(%L, %L)::text', pg_temp.fx('P'), '["x"]')) = 'error 22023'
  AND pg_temp.layout() LIKE 'x[] S2[] renamed[A] new[C]%');
SELECT pg_temp.arrange('alex_chen', '[{"section_id": "S2", "name": "S2"}, {"section_id": "S1", "name": "renamed"}]');
SELECT pg_temp.expect('a missing paper id says so (not "given twice")',
  pg_temp.message_as('alex_chen', format('SELECT public.tag_papers(%L, %L, %L)', pg_temp.fx('P'), ARRAY[pg_temp.fx('A'), NULL], pg_temp.ids(ARRAY['T1']))) LIKE 'invalid_items: a paper id is missing%'
  AND pg_temp.message_as('alex_chen', format('SELECT public.arrange_sections(%L, %L)', pg_temp.fx('P'), '[{"name": "x", "item_ids": [null]}]')) LIKE 'invalid_items: a paper id is missing%');
UPDATE public.vault_publications SET section_position = 3 WHERE id = pg_temp.fx('A');
CREATE TEMP TABLE removed_only AS SELECT pg_temp.arrange('alex_chen', '[]', ARRAY['S1'])::jsonb AS r;
SELECT pg_temp.expect('sections can be removed without listing any; their papers leave at position 0 and count as emptied',
  (SELECT (r ->> 'removed')::int = 1 AND (r ->> 'emptied')::int = 1 FROM removed_only)
  AND (SELECT section_id IS NULL AND section_position = 0 FROM public.vault_publications WHERE id = pg_temp.fx('A'))
  AND NOT EXISTS (SELECT 1 FROM public.vault_sections WHERE id = pg_temp.fx('S1')));
SELECT pg_temp.expect('nothing to list and nothing to remove is refused', pg_temp.arrange('alex_chen', '[]') = 'error 22023');

-- Overlapping calls on one vault run one after another: each holds the vault's write lock until its
-- transaction ends, so two can't deadlock or both create a tag (a real two-session race is
-- scripted outside these tests).
SELECT pg_temp.tag('alex_chen', ARRAY['B'], ARRAY['T1']);
SELECT pg_temp.expect('tag_papers, set_paper_tags and arrange_sections hold the vault''s write lock until the transaction ends',
  pg_temp.holds_lock('refhub:vault-writes:' || pg_temp.fx('P')));
SELECT pg_temp.as_user('alex_chen', format('SELECT public.set_paper_tags(p_publication_id => %L, p_tag_ids => %L)::text', pg_temp.fx('L'), pg_temp.ids(ARRAY['TL'])));
SELECT pg_temp.expect('set_paper_tags on a library paper holds that paper''s write lock',
  pg_temp.holds_lock('refhub:paper-writes:' || pg_temp.fx('L')));

-- At scale: 12 sections, 300 papers, well under the 8 s statement timeout.
WITH made AS (
  INSERT INTO public.vault_publications (vault_id, title, created_by)
  SELECT pg_temp.fx('P'), 'z ' || g, pg_temp.uid('alex_chen') FROM generate_series(1, 300) AS g
  RETURNING id, title)
INSERT INTO fx SELECT replace(title, 'z ', 'Z'), id FROM made;
CREATE TEMP TABLE timing (started timestamptz, result text);
INSERT INTO timing SELECT clock_timestamp(), pg_temp.arrange('alex_chen', (
  SELECT jsonb_agg(jsonb_build_object('name', 'big ' || k, 'item_ids', (SELECT jsonb_agg('Z' || g) FROM generate_series(k * 25 - 24, k * 25) AS g)) ORDER BY k)
  FROM generate_series(1, 12) AS k));
SELECT pg_temp.expect(format('arranging 12 sections and 300 papers takes %s ms', (SELECT round(extract(epoch FROM clock_timestamp() - started) * 1000) FROM timing)),
  (SELECT (result::jsonb ->> 'placed')::int = 300 AND clock_timestamp() - started < interval '8 seconds' FROM timing));

-- Last, as a vault can't be unarchived by a plain update.
UPDATE public.vaults SET archived_at = now() WHERE id = pg_temp.fx('P');
SELECT pg_temp.expect('in an archived vault, tagging and setting tags are refused with a clear error, and nothing changes',
  pg_temp.tag('alex_chen', ARRAY['A'], p_remove => ARRAY['T2']) = 'error 42501'
  AND pg_temp.tag('alex_chen', ARRAY['A'], ARRAY['T1']) = 'error 42501'
  AND pg_temp.set_tags('alex_chen', 'A', '{}') = 'error 42501'
  AND pg_temp.tags_of('A') = 'Method');

ROLLBACK;
