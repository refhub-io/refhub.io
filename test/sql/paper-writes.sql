-- Permission and sync tests for paper writes (#260), against the local stack with test/seed.sh's
-- users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex owns paper K and two vaults holding it: V, shared with lin (editor) and marcus (viewer),
-- and V2. lin and marcus each keep a copy in a vault of their own (L, M). tom forked V (F). sara is
-- a stranger.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p
WHERE p.username IN ('alex_chen', 'lin_zhou', 'marcus_webb', 'sara_kessler', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 5 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;

CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;
CREATE FUNCTION pg_temp.title_of(n text) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE((SELECT title FROM public.vault_publications WHERE id = pg_temp.fx(n)),
                  (SELECT title FROM public.publications WHERE id = pg_temp.fx(n))) $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); lin uuid := pg_temp.uid('lin_zhou'); marcus uuid := pg_temp.uid('marcus_webb'); tom uuid := pg_temp.uid('tom_becker');
  k uuid; v uuid; v2 uuid; l uuid; m uuid; f uuid; vtag uuid; stag uuid; x record; copy_id uuid;
BEGIN
  INSERT INTO public.publications (user_id, title) VALUES (alex, 'Original title') RETURNING id INTO k;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test V', alex, 'private') RETURNING id INTO v;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test V2', alex, 'private') RETURNING id INTO v2;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test L', lin, 'private') RETURNING id INTO l;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test M', marcus, 'private') RETURNING id INTO m;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test F', tom, 'private') RETURNING id INTO f;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, role, shared_by) VALUES (v, lin, 'editor', alex), (v, marcus, 'viewer', alex);
  INSERT INTO public.vault_forks (original_vault_id, forked_vault_id, forked_by) VALUES (v, f, tom);
  INSERT INTO public.tags (name, user_id, vault_id) VALUES ('test vault tag', alex, v) RETURNING id INTO vtag;
  INSERT INTO public.tags (name, user_id, vault_id) VALUES ('test sara''s tag', pg_temp.uid('sara_kessler'), NULL) RETURNING id INTO stag;
  INSERT INTO fx VALUES ('K', k), ('V', v), ('V2', v2), ('L', l), ('M', m), ('F', f), ('vault tag', vtag), ('foreign tag', stag);
  FOR x IN SELECT * FROM (VALUES ('V', v), ('V2', v2), ('L', l), ('M', m), ('F', f)) AS t(vname, vid) LOOP
    INSERT INTO public.vault_publications (vault_id, original_publication_id, title, created_by)
    VALUES (x.vid, k, 'Original title', alex) RETURNING id INTO copy_id;
    INSERT INTO fx VALUES ('copy ' || x.vname, copy_id);
  END LOOP;
END $$;
GRANT SELECT ON fx, who TO authenticated, service_role;

-- Runs p_sql as p_user (null: signed out) and returns the error's SQLSTATE, or 'ok'. auth.uid()
-- reads request.jwt.claim.sub before the claims, and the API's rollup sets it for the rest of the
-- transaction, so both are set: this whole test is one transaction.
CREATE FUNCTION pg_temp.as_user(p_user text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', COALESCE(pg_temp.uid(p_user)::text, ''), true);
  IF p_user IS NULL THEN
    PERFORM set_config('request.jwt.claims', '{"role": "anon"}', true);
    EXECUTE 'SET LOCAL ROLE anon';
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
  END IF;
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
CREATE FUNCTION pg_temp.titles() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(n || '=' || pg_temp.title_of(n), ' ' ORDER BY i)
  FROM unnest(ARRAY['K', 'copy F', 'copy L', 'copy M', 'copy V', 'copy V2']) WITH ORDINALITY AS t(n, i) $$;
CREATE FUNCTION pg_temp.reset_titles() RETURNS void LANGUAGE sql AS $$
  UPDATE public.publications SET title = 'Original title' WHERE id = pg_temp.fx('K');
  UPDATE public.vault_publications SET title = 'Original title' WHERE original_publication_id = pg_temp.fx('K');
$$;

-- Editing a copy
SELECT pg_temp.as_user('lin_zhou', format($q$SELECT public.update_vault_publication(%L, '{"title": "By lin in V"}')$q$, pg_temp.fx('copy V'))) AS r \gset
SELECT pg_temp.expect('an editor of the shared vault edits its copy',
  :'r' = 'ok');
SELECT pg_temp.expect('... and it syncs to the canonical record and every copy but the fork: ' || pg_temp.titles(),
  pg_temp.titles() = 'K=By lin in V copy F=Original title copy L=By lin in V copy M=By lin in V copy V=By lin in V copy V2=By lin in V');
SELECT pg_temp.reset_titles();

SELECT pg_temp.as_user('marcus_webb', format($q$SELECT public.update_vault_publication(%L, '{"title": "By marcus"}')$q$, pg_temp.fx('copy V'))) AS r \gset
SELECT pg_temp.expect('a viewer of the shared vault can''t edit its copy',
  :'r' = '42501');
SELECT pg_temp.as_user('sara_kessler', format($q$SELECT public.update_vault_publication(%L, '{"title": "By sara"}')$q$, pg_temp.fx('copy V'))) AS r \gset
SELECT pg_temp.expect('a stranger can''t edit it',
  :'r' = '42501');
SELECT pg_temp.as_user(NULL, format($q$SELECT public.update_vault_publication(%L, '{"title": "By anon"}')$q$, pg_temp.fx('copy V'))) AS r \gset
SELECT pg_temp.expect('nobody signed out can',
  :'r' = '42501');
SELECT pg_temp.expect('... and none of that changed anything', pg_temp.titles() !~ 'By ');

SELECT pg_temp.as_user('lin_zhou', format($q$SELECT public.update_vault_publication(%L, '{"title": "By lin in L"}')$q$, pg_temp.fx('copy L'))) AS r \gset
SELECT pg_temp.expect('the editor''s edit of their own copy syncs too',
  :'r' = 'ok'
  AND pg_temp.titles() = 'K=By lin in L copy F=Original title copy L=By lin in L copy M=By lin in L copy V=By lin in L copy V2=By lin in L');
SELECT pg_temp.reset_titles();

SELECT pg_temp.as_user('marcus_webb', format($q$SELECT public.update_vault_publication(%L, '{"title": "By marcus in M"}')$q$, pg_temp.fx('copy M'))) AS r \gset
SELECT pg_temp.expect('the viewer''s edit of their own copy stays in it',
  :'r' = 'ok'
  AND pg_temp.titles() = 'K=Original title copy F=Original title copy L=Original title copy M=By marcus in M copy V=Original title copy V2=Original title');
SELECT pg_temp.reset_titles();

SELECT pg_temp.as_user('tom_becker', format($q$SELECT public.update_vault_publication(%L, '{"title": "By tom in F"}')$q$, pg_temp.fx('copy F'))) AS r \gset
SELECT pg_temp.expect('an edit in a fork stays in the fork',
  :'r' = 'ok'
  AND pg_temp.titles() = 'K=Original title copy F=By tom in F copy L=Original title copy M=Original title copy V=Original title copy V2=Original title');
SELECT pg_temp.reset_titles();

SELECT pg_temp.as_user('alex_chen', format($q$SELECT public.update_vault_publication(%L, '{"title": "By alex in V2"}')$q$, pg_temp.fx('copy V2'))) AS r \gset
SELECT pg_temp.expect('the owner''s edit syncs everywhere but the fork',
  :'r' = 'ok'
  AND pg_temp.titles() = 'K=By alex in V2 copy F=Original title copy L=By alex in V2 copy M=By alex in V2 copy V=By alex in V2 copy V2=By alex in V2');
SELECT pg_temp.reset_titles();

SELECT pg_temp.as_user('lin_zhou', format($q$SELECT public.update_vault_publication(%L, '{"important": true, "reading_state": "read", "notes": "lin''s note"}')$q$, pg_temp.fx('copy V'))) AS r \gset
SELECT pg_temp.expect('a copy''s own fields stay in that copy',
  :'r' = 'ok'
  AND (SELECT important AND reading_state = 'read' AND notes = 'lin''s note' FROM public.vault_publications WHERE id = pg_temp.fx('copy V'))
  AND (SELECT count(*) FROM public.vault_publications WHERE original_publication_id = pg_temp.fx('K') AND (important OR reading_state = 'read' OR notes IS NOT NULL)) = 1
  AND (SELECT notes IS NULL AND NOT important FROM public.publications WHERE id = pg_temp.fx('K')));
SELECT pg_temp.as_user('lin_zhou', format($q$SELECT public.update_vault_publication(%L, '{"featured": true}')$q$, pg_temp.fx('copy V'))) AS r \gset
SELECT pg_temp.expect('featuring a paper stays the vault owner''s: the editor is refused',
  :'r' = 'P0001');
SELECT pg_temp.as_user('alex_chen', format($q$SELECT public.update_vault_publication(%L, '{"featured": true, "featured_note": "start here"}')$q$, pg_temp.fx('copy V'))) AS r \gset
SELECT pg_temp.expect('... and the owner features it, in that copy only',
  :'r' = 'ok'
  AND (SELECT count(*) FROM public.vault_publications WHERE original_publication_id = pg_temp.fx('K') AND featured) = 1);

-- Editing the canonical record
SELECT pg_temp.as_user('alex_chen', format($q$SELECT public.update_publication(%L, '{"title": "Canonical by alex"}')$q$, pg_temp.fx('K'))) AS r \gset
SELECT pg_temp.expect('the owner edits the canonical record, and it syncs everywhere but the fork',
  :'r' = 'ok'
  AND pg_temp.titles() = 'K=Canonical by alex copy F=Original title copy L=Canonical by alex copy M=Canonical by alex copy V=Canonical by alex copy V2=Canonical by alex');
SELECT pg_temp.reset_titles();
SELECT pg_temp.as_user('lin_zhou', format($q$SELECT public.update_publication(%L, '{"title": "Canonical by lin"}')$q$, pg_temp.fx('K'))) AS r \gset
SELECT pg_temp.expect('an editor can''t edit the canonical record directly',
  :'r' = '42501'
  AND pg_temp.titles() !~ 'lin');

-- The API's rollup, which runs as the service role with the actor as a parameter
SET LOCAL ROLE service_role;
SELECT public.update_vault_publication_with_rollup(pg_temp.fx('copy F'), pg_temp.fx('F'), '{"title": "API, tom in F"}', pg_temp.uid('tom_becker'));
RESET ROLE;
SELECT pg_temp.expect('through the API, an edit in a fork stays in the fork too',
  pg_temp.titles() = 'K=Original title copy F=API, tom in F copy L=Original title copy M=Original title copy V=Original title copy V2=Original title');
SELECT pg_temp.reset_titles();

-- Creating a paper
SELECT pg_temp.as_user('lin_zhou', format($q$SELECT public.create_vault_publication(%L, '{"title": "New by lin", "year": 2024, "authors": ["A", "B"], "important": true}', ARRAY[%L]::uuid[])$q$, pg_temp.fx('V'), pg_temp.fx('vault tag'))) AS r \gset
SELECT pg_temp.expect('an editor adds a paper with the vault''s tag',
  :'r' = 'ok'
  AND (SELECT count(*) FROM public.vault_publications vp JOIN public.publications p ON p.id = vp.original_publication_id
       WHERE vp.vault_id = pg_temp.fx('V') AND vp.title = 'New by lin' AND vp.year = 2024 AND vp.authors = ARRAY['A', 'B'] AND vp.important
         AND p.user_id = pg_temp.uid('lin_zhou') AND vp.created_by = pg_temp.uid('lin_zhou') AND vp.reading_state = 'unread') = 1
  AND (SELECT count(*) FROM public.publication_tags pt JOIN public.vault_publications vp ON vp.id = pt.vault_publication_id
       WHERE vp.title = 'New by lin' AND pt.tag_id = pg_temp.fx('vault tag')) = 1);
SELECT pg_temp.as_user('marcus_webb', format($q$SELECT public.create_vault_publication(%L, '{"title": "New by marcus"}')$q$, pg_temp.fx('V'))) AS r \gset
SELECT pg_temp.expect('a viewer can''t add one',
  :'r' = '42501');
SELECT pg_temp.as_user('sara_kessler', format($q$SELECT public.create_vault_publication(%L, '{"title": "New by sara"}')$q$, pg_temp.fx('V'))) AS r \gset
SELECT pg_temp.expect('nor can a stranger',
  :'r' = '42501');
SELECT pg_temp.as_user('lin_zhou', format($q$SELECT public.create_vault_publication(%L, '{"title": "New with a foreign tag"}', ARRAY[%L]::uuid[])$q$, pg_temp.fx('V'), pg_temp.fx('foreign tag'))) AS r \gset
SELECT pg_temp.expect('someone else''s tag is refused',
  :'r' = '42501');
SELECT pg_temp.as_user('lin_zhou', format($q$SELECT public.create_vault_publication(%L, '{"title": "  "}')$q$, pg_temp.fx('V'))) AS r \gset
SELECT pg_temp.expect('a paper needs a title',
  :'r' = '23502');
SELECT pg_temp.as_user('lin_zhou', format($q$SELECT public.create_vault_publication(%L, '{"title": "Half made", "section_id": "00000000-0000-4000-8000-00000000dead"}')$q$, pg_temp.fx('V'))) AS r \gset
SELECT pg_temp.expect('a failure after the canonical record leaves nothing behind',
  :'r' = '23503'
  AND NOT EXISTS (SELECT 1 FROM public.publications WHERE title = 'Half made')
  AND NOT EXISTS (SELECT 1 FROM public.vault_publications WHERE title = 'Half made'));
SELECT pg_temp.expect('... and nothing the refused calls tried exists',
  NOT EXISTS (SELECT 1 FROM public.publications WHERE title IN ('New by marcus', 'New by sara', 'New with a foreign tag')));

-- Creating a paper through the API, which runs as the service role with the user as a parameter
-- (refhub-io/.netlify#52).
CREATE FUNCTION pg_temp.as_service(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE 'SET LOCAL ROLE service_role';
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    EXECUTE 'RESET ROLE';
    RETURN SQLSTATE;
  END;
  EXECUTE 'RESET ROLE';
  RETURN 'ok';
END $$;
SELECT pg_temp.as_service(format($q$SELECT public.create_vault_publication_as(%L, '{"title": "New through the API", "year": 2025}', '{}', %L)$q$, pg_temp.fx('V'), pg_temp.uid('lin_zhou'))) AS r \gset
SELECT pg_temp.expect('through the API, an editor adds a paper in one call',
  :'r' = 'ok'
  AND (SELECT count(*) FROM public.vault_publications vp JOIN public.publications p ON p.id = vp.original_publication_id
       WHERE vp.vault_id = pg_temp.fx('V') AND vp.title = 'New through the API' AND vp.year = 2025 AND p.title = 'New through the API'
         AND p.user_id = pg_temp.uid('lin_zhou') AND vp.created_by = pg_temp.uid('lin_zhou') AND vp.version = 1) = 1);
SELECT pg_temp.as_service(format($q$SELECT public.create_vault_publication_as(%L, '{"title": "API by marcus"}', '{}', %L)$q$, pg_temp.fx('V'), pg_temp.uid('marcus_webb'))) AS r \gset
SELECT pg_temp.expect('... a viewer can''t, through the API either', :'r' = '42501');
SELECT pg_temp.as_service(format($q$SELECT public.create_vault_publication_as(%L, '{"title": "API without a user"}', '{}', NULL)$q$, pg_temp.fx('V'))) AS r \gset
SELECT pg_temp.expect('... nor a call that names no user', :'r' = '42501');
SELECT pg_temp.as_user('lin_zhou', format($q$SELECT public.create_vault_publication_as(%L, '{"title": "Signed in, naming a user"}', '{}', %L)$q$, pg_temp.fx('V'), pg_temp.uid('alex_chen'))) AS r \gset
SELECT pg_temp.expect('signed-in users can''t call the API''s version', :'r' = '42501');
SELECT pg_temp.expect('... and none of those refused calls left anything',
  NOT EXISTS (SELECT 1 FROM public.publications WHERE title IN ('API by marcus', 'API without a user', 'Signed in, naming a user')));
ROLLBACK;
