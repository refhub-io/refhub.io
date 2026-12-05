-- Accepting an inbox item in the web app (#225), against the local stack with test/seed.sh's users.
-- Run with test/sql/run.sh. Everything rolls back.
--
-- alex owns vault A, with tag TA, shared with lin (editor) and marcus (viewer). sara owns vault B,
-- with tag TB. Each of them has a pending inbox item, and alex has a second one. Accepting an item
-- files it as a new paper in a vault, in one call: the paper, its copy in the vault, its tag links
-- and the item's new status.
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
DECLARE alex uuid := pg_temp.uid('alex_chen'); sara uuid := pg_temp.uid('sara_kessler'); a uuid; b uuid; ta uuid; tb uuid; i uuid; w record;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test A', alex, 'private') RETURNING id INTO a;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test B', sara, 'private') RETURNING id INTO b;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, role, shared_by)
  VALUES (a, pg_temp.uid('lin_zhou'), 'editor', alex), (a, pg_temp.uid('marcus_webb'), 'viewer', alex);
  INSERT INTO public.tags (name, user_id, vault_id) VALUES ('test A tag', alex, a) RETURNING id INTO ta;
  INSERT INTO public.tags (name, user_id, vault_id) VALUES ('test B tag', sara, b) RETURNING id INTO tb;
  INSERT INTO fx VALUES ('A', a), ('B', b), ('TA', ta), ('TB', tb);
  FOR w IN SELECT username, user_id FROM who UNION ALL SELECT 'second of alex_chen', alex LOOP
    INSERT INTO public.inbox_items (user_id, source_type, source_ref, parsed_fields)
    VALUES (w.user_id, 'manual', 'test ' || w.username,
            jsonb_build_object('title', 'Inbox paper of ' || w.username, 'authors', jsonb_build_array('Ada', 'Grace'), 'year', '2021'))
    RETURNING id INTO i;
    INSERT INTO fx VALUES ('item of ' || w.username, i);
  END LOOP;
END $$;
GRANT SELECT ON fx, who TO authenticated;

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
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
-- The web app's call: accept p_item into p_vault with the named tags.
CREATE FUNCTION pg_temp.accept_sql(p_item text, p_vault text, p_tags text[] DEFAULT '{}') RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT * FROM public.accept_inbox_item(%L::uuid, %L::uuid, %L::uuid[])',
    pg_temp.fx(p_item), pg_temp.fx(p_vault), ARRAY(SELECT pg_temp.fx(t) FROM unnest(p_tags) AS t)) $$;
CREATE FUNCTION pg_temp.papers(p_title text) RETURNS bigint LANGUAGE sql AS $$
  SELECT count(*) FROM public.publications WHERE title = p_title $$;
CREATE FUNCTION pg_temp.status(p_item text) RETURNS text LANGUAGE sql AS $$
  SELECT status FROM public.inbox_items WHERE id = pg_temp.fx(p_item) $$;

-- The owner.
SELECT pg_temp.as_user('alex_chen', pg_temp.accept_sql('item of alex_chen', 'A', ARRAY['TA', 'TB'])) AS r \gset
SELECT pg_temp.expect('the owner files an item as a new paper in their vault',
  :'r' = 'ok'
  AND (SELECT count(*) FROM public.publications AS p
       WHERE p.title = 'Inbox paper of alex_chen' AND p.user_id = pg_temp.uid('alex_chen')
         AND p.authors = ARRAY['Ada', 'Grace'] AND p.year = 2021) = 1
  AND (SELECT count(*) FROM public.vault_publications AS vp JOIN public.publications AS p ON p.id = vp.original_publication_id
       WHERE p.title = 'Inbox paper of alex_chen' AND vp.vault_id = pg_temp.fx('A')) = 1
  AND (SELECT i.status = 'accepted' AND i.filed_publication_id = p.id
       FROM public.inbox_items AS i, public.publications AS p
       WHERE i.id = pg_temp.fx('item of alex_chen') AND p.title = 'Inbox paper of alex_chen'));
SELECT pg_temp.expect('... linked to the vault''s tag, but not to another vault''s',
  (SELECT array_agg(pt.tag_id) FROM public.publication_tags AS pt
   JOIN public.vault_publications AS vp ON vp.id = pt.vault_publication_id
   JOIN public.publications AS p ON p.id = vp.original_publication_id
   WHERE p.title = 'Inbox paper of alex_chen') = ARRAY[pg_temp.fx('TA')]);

-- An editor and a viewer of the shared vault.
SELECT pg_temp.as_user('lin_zhou', pg_temp.accept_sql('item of lin_zhou', 'A')) AS r \gset
SELECT pg_temp.expect('an editor of a shared vault can file into it',
  :'r' = 'ok'
  AND (SELECT count(*) FROM public.vault_publications AS vp JOIN public.publications AS p ON p.id = vp.original_publication_id
       WHERE p.title = 'Inbox paper of lin_zhou' AND p.user_id = pg_temp.uid('lin_zhou') AND vp.vault_id = pg_temp.fx('A')) = 1
  AND pg_temp.status('item of lin_zhou') = 'accepted');
SELECT pg_temp.as_user('marcus_webb', pg_temp.accept_sql('item of marcus_webb', 'A')) AS r \gset
SELECT pg_temp.expect('a viewer can''t, and nothing is made',
  :'r' = '42501' AND pg_temp.papers('Inbox paper of marcus_webb') = 0 AND pg_temp.status('item of marcus_webb') = 'pending');

-- Whose item, and how often.
SELECT pg_temp.as_user('sara_kessler', pg_temp.accept_sql('item of second of alex_chen', 'B')) AS r \gset
SELECT pg_temp.expect('nobody can file someone else''s item, even into their own vault',
  :'r' = 'P0002' AND pg_temp.papers('Inbox paper of second of alex_chen') = 0
  AND pg_temp.status('item of second of alex_chen') = 'pending');
SELECT pg_temp.as_user('alex_chen', pg_temp.accept_sql('item of alex_chen', 'A')) AS r \gset
SELECT pg_temp.expect('an item can''t be filed twice',
  :'r' = '23514' AND pg_temp.papers('Inbox paper of alex_chen') = 1);

-- Who may call which version.
SELECT pg_temp.expect('signed-out visitors can''t file items, and signed-in users can''t use the API''s version',
  NOT has_function_privilege('anon', 'public.accept_inbox_item(uuid, uuid, uuid[])', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.accept_inbox_item(uuid, uuid, uuid[])', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.accept_inbox_item(uuid, uuid, uuid[], uuid)', 'EXECUTE'));

ROLLBACK;
