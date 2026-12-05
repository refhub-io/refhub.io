-- Who may write tags and tag links, against the local stack with test/seed.sh's users. Run with
-- test/sql/run.sh. Everything rolls back.
--
-- alex owns a public vault P holding paper C, with vault tags T and T2 and a link from C to T2. P
-- is shared with lin (editor) and marcus (viewer); sara is a stranger. Writing needs the owner or
-- an editor, as for papers (#242): public visibility only grants reading.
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
DECLARE alex uuid := pg_temp.uid('alex_chen'); k uuid; p uuid; c uuid; t uuid; t2 uuid; link uuid;
BEGIN
  INSERT INTO public.publications (user_id, title) VALUES (alex, 'Tag test paper') RETURNING id INTO k;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test P', alex, 'public') RETURNING id INTO p;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, role, shared_by)
  VALUES (p, pg_temp.uid('lin_zhou'), 'editor', alex), (p, pg_temp.uid('marcus_webb'), 'viewer', alex);
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, created_by)
  VALUES (p, k, 'Tag test paper', alex) RETURNING id INTO c;
  INSERT INTO public.tags (name, user_id, vault_id) VALUES ('test tag', alex, p) RETURNING id INTO t;
  INSERT INTO public.tags (name, user_id, vault_id) VALUES ('test tag 2', alex, p) RETURNING id INTO t2;
  INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (c, t2) RETURNING id INTO link;
  INSERT INTO fx VALUES ('P', p), ('C', c), ('T', t), ('T2', t2), ('link', link);
END $$;
GRANT SELECT ON fx, who TO authenticated, anon;

-- Runs p_sql as p_user and returns the error's SQLSTATE, or 'ok'. auth.uid() reads
-- request.jwt.claim.sub before the claims, so both are set.
CREATE FUNCTION pg_temp.as_user(p_user text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    EXECUTE 'RESET ROLE';
    RETURN SQLSTATE;
  END;
  EXECUTE 'RESET ROLE';
  RETURN 'ok';
END $$;
-- Runs a count query as p_user.
CREATE FUNCTION pg_temp.count_as(p_user text, p_sql text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', pg_temp.uid(p_user)::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  EXECUTE p_sql INTO n;
  EXECUTE 'RESET ROLE';
  RETURN n;
END $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
CREATE FUNCTION pg_temp.link_sql(p_tag text) RETURNS text LANGUAGE sql AS $$
  SELECT format('INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (%L, %L)', pg_temp.fx('C'), pg_temp.fx(p_tag)) $$;
CREATE FUNCTION pg_temp.vault_tag_sql(p_user text, p_name text) RETURNS text LANGUAGE sql AS $$
  SELECT format('INSERT INTO public.tags (name, user_id, vault_id) VALUES (%L, %L, %L)', p_name, pg_temp.uid(p_user), pg_temp.fx('P')) $$;
CREATE FUNCTION pg_temp.state() RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ',
    'T=' || COALESCE((SELECT name FROM public.tags WHERE id = pg_temp.fx('T')), 'gone'),
    'T2=' || COALESCE((SELECT name FROM public.tags WHERE id = pg_temp.fx('T2')), 'gone'),
    'link=' || EXISTS (SELECT 1 FROM public.publication_tags WHERE id = pg_temp.fx('link')),
    'tags_in_P=' || (SELECT count(*) FROM public.tags WHERE vault_id = pg_temp.fx('P')),
    'links_on_C=' || (SELECT count(*) FROM public.publication_tags WHERE vault_publication_id = pg_temp.fx('C'))) $$;

-- A stranger to a public vault.
SELECT pg_temp.expect('a stranger can''t link a tag in a public vault', pg_temp.as_user('sara_kessler', pg_temp.link_sql('T')) = '42501');
SELECT pg_temp.expect('a stranger can''t create a tag in a public vault', pg_temp.as_user('sara_kessler', pg_temp.vault_tag_sql('sara_kessler', 'sara''s tag')) = '42501');
SELECT pg_temp.as_user('sara_kessler', format('UPDATE public.tags SET name = %L WHERE id = %L', 'renamed', pg_temp.fx('T')));
SELECT pg_temp.as_user('sara_kessler', format('DELETE FROM public.publication_tags WHERE id = %L', pg_temp.fx('link')));
SELECT pg_temp.as_user('sara_kessler', format('DELETE FROM public.tags WHERE id = %L', pg_temp.fx('T2')));
SELECT pg_temp.expect('a stranger can''t rename, unlink or delete a public vault''s tags',
  pg_temp.state() = 'T=test tag T2=test tag 2 link=true tags_in_P=2 links_on_C=1');
SELECT pg_temp.expect('a stranger still sees a public vault''s tags and tag links',
  pg_temp.count_as('sara_kessler', format('SELECT count(*) FROM public.tags WHERE vault_id = %L', pg_temp.fx('P'))) = 2
  AND pg_temp.count_as('sara_kessler', format('SELECT count(*) FROM public.publication_tags WHERE vault_publication_id = %L', pg_temp.fx('C'))) = 1);
CREATE TEMP TABLE own_tag (id uuid);
GRANT INSERT, SELECT ON own_tag TO authenticated;
SELECT pg_temp.expect('a stranger can still create a personal tag',
  pg_temp.as_user('sara_kessler', format('WITH t AS (INSERT INTO public.tags (name, user_id) VALUES (%L, %L) RETURNING id) INSERT INTO own_tag SELECT id FROM t', 'sara''s own tag', pg_temp.uid('sara_kessler'))) = 'ok');
SELECT pg_temp.expect('... but can''t move it into the vault',
  pg_temp.as_user('sara_kessler', format('UPDATE public.tags SET vault_id = %L WHERE id = %L', pg_temp.fx('P'), (SELECT id FROM own_tag))) = '42501');

-- A viewer.
SELECT pg_temp.expect('a viewer can''t link a tag or create one',
  pg_temp.as_user('marcus_webb', pg_temp.link_sql('T')) = '42501'
  AND pg_temp.as_user('marcus_webb', pg_temp.vault_tag_sql('marcus_webb', 'marcus''s tag')) = '42501');

-- An editor and the owner.
SELECT pg_temp.expect('an editor can link a tag, rename one and create one',
  pg_temp.as_user('lin_zhou', pg_temp.link_sql('T')) = 'ok'
  AND pg_temp.as_user('lin_zhou', format('UPDATE public.tags SET name = %L WHERE id = %L', 'lin''s name', pg_temp.fx('T'))) = 'ok'
  AND pg_temp.as_user('lin_zhou', pg_temp.vault_tag_sql('lin_zhou', 'lin''s tag')) = 'ok'
  AND pg_temp.state() = 'T=lin''s name T2=test tag 2 link=true tags_in_P=3 links_on_C=2');
SELECT pg_temp.expect('the owner can unlink a tag and delete one',
  pg_temp.as_user('alex_chen', format('DELETE FROM public.publication_tags WHERE id = %L', pg_temp.fx('link'))) = 'ok'
  AND pg_temp.as_user('alex_chen', format('DELETE FROM public.tags WHERE id = %L', pg_temp.fx('T2'))) = 'ok'
  AND pg_temp.state() = 'T=lin''s name T2=gone link=false tags_in_P=2 links_on_C=1');

-- Which tag a link may use. sara also owns a public vault Q with tag TQ, and C is a copy of alex's
-- canonical paper K.
DO $$
DECLARE q uuid; tq uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test Q', pg_temp.uid('sara_kessler'), 'public') RETURNING id INTO q;
  INSERT INTO public.tags (name, user_id, vault_id) VALUES ('test Q tag', pg_temp.uid('sara_kessler'), q) RETURNING id INTO tq;
  INSERT INTO fx VALUES ('Q', q), ('TQ', tq),
    ('K', (SELECT original_publication_id FROM public.vault_publications WHERE id = pg_temp.fx('C')));
END $$;
CREATE TEMP TABLE lin_tag (id uuid);
GRANT INSERT, SELECT ON lin_tag TO authenticated;
SELECT pg_temp.as_user('lin_zhou', format('WITH t AS (INSERT INTO public.tags (name, user_id) VALUES (%L, %L) RETURNING id) INSERT INTO lin_tag SELECT id FROM t', 'lin''s own tag', pg_temp.uid('lin_zhou')));
INSERT INTO fx SELECT 'lin tag', id FROM lin_tag;
SELECT pg_temp.expect('an editor can''t link another vault''s tag, even a public one', pg_temp.as_user('lin_zhou', pg_temp.link_sql('TQ')) = '42501');
SELECT pg_temp.expect('... but can link a personal tag of their own', pg_temp.as_user('lin_zhou', pg_temp.link_sql('lin tag')) = 'ok');
SELECT pg_temp.expect('the owner can link their own tag to their canonical paper, but not another vault''s',
  pg_temp.as_user('alex_chen', format('INSERT INTO public.publication_tags (publication_id, tag_id) VALUES (%L, %L)', pg_temp.fx('K'), pg_temp.fx('T'))) = 'ok'
  AND pg_temp.as_user('alex_chen', format('INSERT INTO public.publication_tags (publication_id, tag_id) VALUES (%L, %L)', pg_temp.fx('K'), pg_temp.fx('TQ'))) = '42501');

-- The researchers directory.
SELECT pg_temp.expect('signed-out visitors can''t list researchers; signed-in users can',
  NOT has_function_privilege('anon', 'public.get_researchers(text, text, integer, integer)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.get_researchers(text, text, integer, integer)', 'EXECUTE'));

ROLLBACK;
