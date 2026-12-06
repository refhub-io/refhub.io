-- Who may read and write tag links (publication_tags), against the local stack with test/seed.sh's
-- users. Run with test/sql/run.sh. Everything rolls back.
--
-- The policies call SECURITY DEFINER helpers (20261208000000_publication_tags_rls_helpers.sql) instead
-- of subqueries that set off other tables' row-level security; these checks pin the rules they keep.
-- alex owns a private vault P (lin editor, marcus viewer), a public vault Q, and an archived vault A
-- (lin editor). sara is a stranger. Each has a paper with a tag link; alex also has a canonical
-- paper K with a link, and lin a personal tag.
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
DECLARE alex uuid := pg_temp.uid('alex_chen'); lin uuid := pg_temp.uid('lin_zhou');
  v uuid; k uuid; c uuid; t uuid; t2 uuid; l uuid; name text; vis public.vault_visibility;
BEGIN
  FOREACH name IN ARRAY ARRAY['P', 'Q', 'A'] LOOP
    vis := CASE name WHEN 'Q' THEN 'public' ELSE 'private' END;
    INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test ' || name, alex, vis) RETURNING id INTO v;
    INSERT INTO public.publications (user_id, title) VALUES (alex, 'paper in ' || name) RETURNING id INTO k;
    INSERT INTO public.vault_publications (vault_id, original_publication_id, title, created_by) VALUES (v, k, 'paper in ' || name, alex) RETURNING id INTO c;
    INSERT INTO public.tags (name, user_id, vault_id) VALUES ('tag ' || name, alex, v) RETURNING id INTO t;
    INSERT INTO public.tags (name, user_id, vault_id) VALUES ('tag2 ' || name, alex, v) RETURNING id INTO t2;
    INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (c, t) RETURNING id INTO l;
    INSERT INTO fx VALUES (name, v), (name || ' paper', c), (name || ' tag', t), (name || ' tag2', t2), (name || ' link', l), (name || ' canonical', k);
  END LOOP;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, role, shared_by) VALUES
    (pg_temp.fx('P'), lin, 'editor', alex), (pg_temp.fx('P'), pg_temp.uid('marcus_webb'), 'viewer', alex), (pg_temp.fx('A'), lin, 'editor', alex);
  -- a link on alex's canonical paper (in P through vault_papers), and lin's personal tag
  INSERT INTO public.vault_papers (vault_id, publication_id, added_by) VALUES (pg_temp.fx('P'), pg_temp.fx('P canonical'), alex);
  INSERT INTO public.publication_tags (publication_id, tag_id) VALUES (pg_temp.fx('P canonical'), pg_temp.fx('P tag')) RETURNING id INTO l;
  INSERT INTO fx VALUES ('K link', l);
  INSERT INTO public.tags (name, user_id) VALUES ('lin personal', lin) RETURNING id INTO t;
  INSERT INTO fx VALUES ('lin personal', t);
  UPDATE public.vaults SET archived_at = now() WHERE id = pg_temp.fx('A');
END $$;
GRANT SELECT ON fx, who TO authenticated, anon;

CREATE FUNCTION pg_temp.as_user(p_user text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', COALESCE(pg_temp.uid(p_user)::text, ''), true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', CASE WHEN p_user = 'anon' THEN 'anon' ELSE 'authenticated' END)::text, true);
  EXECUTE 'SET LOCAL ROLE ' || CASE WHEN p_user = 'anon' THEN 'anon' ELSE 'authenticated' END;
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    EXECUTE 'RESET ROLE';
    RETURN SQLSTATE;
  END;
  EXECUTE 'RESET ROLE';
  RETURN 'ok';
END $$;
-- How many of the named links p_user can see.
CREATE FUNCTION pg_temp.sees(p_user text, VARIADIC p_links text[]) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', COALESCE(pg_temp.uid(p_user)::text, ''), true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', CASE WHEN p_user = 'anon' THEN 'anon' ELSE 'authenticated' END)::text, true);
  EXECUTE 'SET LOCAL ROLE ' || CASE WHEN p_user = 'anon' THEN 'anon' ELSE 'authenticated' END;
  SELECT count(*) INTO n FROM public.publication_tags WHERE id IN (SELECT pg_temp.fx(x) FROM unnest(p_links) x);
  EXECUTE 'RESET ROLE';
  RETURN n;
END $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
CREATE FUNCTION pg_temp.link(p_paper text, p_tag text) RETURNS text LANGUAGE sql AS $$
  SELECT format('INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (%L, %L)', pg_temp.fx(p_paper), pg_temp.fx(p_tag)) $$;
CREATE FUNCTION pg_temp.unlink(p_link text) RETURNS text LANGUAGE sql AS $$
  SELECT format('DELETE FROM public.publication_tags WHERE id = %L', pg_temp.fx(p_link)) $$;
CREATE FUNCTION pg_temp.exists_link(p_link text) RETURNS boolean LANGUAGE sql AS $$
  SELECT EXISTS (SELECT 1 FROM public.publication_tags WHERE id = pg_temp.fx(p_link)) $$;

-- Reading
SELECT pg_temp.expect('the owner sees every link, the canonical paper''s too', pg_temp.sees('alex_chen', 'P link', 'Q link', 'A link', 'K link') = 4);
SELECT pg_temp.expect('an editor and a viewer see the shared vault''s links', pg_temp.sees('lin_zhou', 'P link', 'K link') = 2 AND pg_temp.sees('marcus_webb', 'P link', 'K link') = 2);
SELECT pg_temp.expect('a stranger sees only the public vault''s links', pg_temp.sees('sara_kessler', 'P link', 'Q link', 'A link', 'K link') = 1 AND pg_temp.sees('sara_kessler', 'Q link') = 1);
SELECT pg_temp.expect('a signed-out visitor sees only the public vault''s links', pg_temp.sees('anon', 'P link', 'Q link', 'A link', 'K link') = 1 AND pg_temp.sees('anon', 'Q link') = 1);

-- Writing on vault papers
SELECT pg_temp.expect('a viewer, a stranger and a visitor can''t link or unlink',
  pg_temp.as_user('marcus_webb', pg_temp.link('P paper', 'P tag2')) = '42501'
  AND pg_temp.as_user('sara_kessler', pg_temp.link('Q paper', 'Q tag2')) = '42501'
  AND pg_temp.as_user('anon', pg_temp.link('Q paper', 'Q tag2')) <> 'ok');
SELECT pg_temp.as_user('marcus_webb', pg_temp.unlink('P link')), pg_temp.as_user('sara_kessler', pg_temp.unlink('Q link'));
SELECT pg_temp.expect('... and their unlinks remove nothing', pg_temp.exists_link('P link') AND pg_temp.exists_link('Q link'));
SELECT pg_temp.expect('an editor can link a vault tag and their personal tag, not another vault''s',
  pg_temp.as_user('lin_zhou', pg_temp.link('P paper', 'P tag2')) = 'ok'
  AND pg_temp.as_user('lin_zhou', pg_temp.link('P paper', 'lin personal')) = 'ok'
  AND pg_temp.as_user('lin_zhou', pg_temp.link('P paper', 'Q tag')) = '42501');
SELECT pg_temp.expect('an editor can unlink', pg_temp.as_user('lin_zhou', pg_temp.unlink('P link')) = 'ok' AND NOT pg_temp.exists_link('P link'));
SELECT pg_temp.expect('nobody writes in an archived vault, editor or owner',
  pg_temp.as_user('lin_zhou', pg_temp.link('A paper', 'A tag2')) = '42501'
  AND pg_temp.as_user('alex_chen', pg_temp.link('A paper', 'A tag2')) = '42501');
SELECT pg_temp.as_user('lin_zhou', pg_temp.unlink('A link')), pg_temp.as_user('alex_chen', pg_temp.unlink('A link'));
SELECT pg_temp.expect('... nor unlinks there', pg_temp.exists_link('A link'));

-- Writing on canonical papers
SELECT pg_temp.expect('the owner and an editor of a vault holding the canonical paper can link it; a viewer can''t',
  pg_temp.as_user('alex_chen', format('INSERT INTO public.publication_tags (publication_id, tag_id) VALUES (%L, %L)', pg_temp.fx('P canonical'), pg_temp.fx('P tag2'))) = 'ok'
  AND pg_temp.as_user('lin_zhou', format('INSERT INTO public.publication_tags (publication_id, tag_id) VALUES (%L, %L)', pg_temp.fx('P canonical'), pg_temp.fx('lin personal'))) = 'ok'
  AND pg_temp.as_user('marcus_webb', format('INSERT INTO public.publication_tags (publication_id, tag_id) VALUES (%L, %L)', pg_temp.fx('P canonical'), pg_temp.fx('Q tag2'))) = '42501');

-- The helpers are callable by the roles the policies run as, and nobody else gained anything.
SELECT pg_temp.expect('the policy helpers are executable by anon and authenticated as needed',
  has_function_privilege('anon', 'public.publication_tag_vault_paper_readable(uuid)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.publication_tag_vault_paper_writable(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.publication_tag_vault_paper_writable(uuid)', 'EXECUTE'));

ROLLBACK;
