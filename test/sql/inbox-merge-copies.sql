-- Inbox duplicates of vault copies (refhub.io/promo walkthrough bug): a paper can live in a vault
-- with no library record (forks, API imports). The inbox can point a duplicate, and a merge, at
-- such a copy as well as at a library record, but never at both. Against the local stack with
-- test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p WHERE p.username IN ('alex_chen');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 1 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); a uuid; c uuid; p uuid; i uuid; j uuid;
BEGIN
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('test A', alex, 'private') RETURNING id INTO a;
  -- a copy with no library record, and a library record
  INSERT INTO public.vault_publications (vault_id, title, authors, year, created_by)
  VALUES (a, 'A copy only', ARRAY['Ada'], 2020, alex) RETURNING id INTO c;
  INSERT INTO public.publications (user_id, title, authors, year) VALUES (alex, 'A library paper', ARRAY['Grace'], 2021) RETURNING id INTO p;
  INSERT INTO public.inbox_items (user_id, source_type, source_ref, parsed_fields)
  VALUES (alex, 'manual', 'test one', '{"title": "A copy only"}') RETURNING id INTO i;
  INSERT INTO public.inbox_items (user_id, source_type, source_ref, parsed_fields)
  VALUES (alex, 'manual', 'test two', '{"title": "A library paper"}') RETURNING id INTO j;
  INSERT INTO fx VALUES ('A', a), ('copy', c), ('paper', p), ('item', i), ('item2', j);
END $$;
GRANT SELECT ON fx, who TO authenticated;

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
CREATE FUNCTION pg_temp.item(p_name text) RETURNS public.inbox_items LANGUAGE sql AS $$
  SELECT * FROM public.inbox_items WHERE id = pg_temp.fx(p_name) $$;

SELECT pg_temp.as_user('alex_chen', format('UPDATE public.inbox_items SET duplicate_of_vault_publication_id = %L WHERE id = %L',
  pg_temp.fx('copy'), pg_temp.fx('item'))) AS r \gset
SELECT pg_temp.expect('an item can be a duplicate of a vault copy with no library record',
  :'r' = 'ok' AND (pg_temp.item('item')).duplicate_of_vault_publication_id = pg_temp.fx('copy'));

SELECT pg_temp.as_user('alex_chen', format('UPDATE public.inbox_items SET duplicate_of_publication_id = %L WHERE id = %L',
  pg_temp.fx('paper'), pg_temp.fx('item'))) AS r \gset
SELECT pg_temp.expect('an item is a duplicate of one paper: a library record or a copy, not both',
  :'r' = '23514' AND (pg_temp.item('item')).duplicate_of_publication_id IS NULL);

SELECT pg_temp.as_user('alex_chen', format('UPDATE public.inbox_items SET status = %L, filed_vault_publication_id = %L WHERE id = %L',
  'merged', pg_temp.fx('copy'), pg_temp.fx('item'))) AS r \gset
SELECT pg_temp.expect('merging into a vault copy records the copy',
  :'r' = 'ok' AND (pg_temp.item('item')).status = 'merged' AND (pg_temp.item('item')).filed_vault_publication_id = pg_temp.fx('copy'));

SELECT pg_temp.as_user('alex_chen', format('UPDATE public.inbox_items SET filed_publication_id = %L, filed_vault_publication_id = %L WHERE id = %L',
  pg_temp.fx('paper'), pg_temp.fx('copy'), pg_temp.fx('item2'))) AS r \gset
SELECT pg_temp.expect('an item is filed as one paper, not both',
  :'r' = '23514' AND (pg_temp.item('item2')).filed_vault_publication_id IS NULL);

DELETE FROM public.vault_publications WHERE id = pg_temp.fx('copy');
SELECT pg_temp.expect('deleting the copy clears the item''s pointers, and keeps the item',
  (pg_temp.item('item')).id IS NOT NULL
  AND (pg_temp.item('item')).duplicate_of_vault_publication_id IS NULL
  AND (pg_temp.item('item')).filed_vault_publication_id IS NULL);

ROLLBACK;
