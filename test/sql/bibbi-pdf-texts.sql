-- bibbi's saved PDF text (refhub-io/refhub.io#447, slice 3: bibbi reads PDFs), per user and paper, the
-- API's alone like the other bibbi tables: no user, signed in or not, can read or write a row, not
-- even their own. Rows go with the account and with the paper. Run with test/sql/run.sh. Everything
-- rolls back.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p WHERE p.username IN ('alex_chen', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 2 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
SELECT user_id AS alex FROM who WHERE username = 'alex_chen' \gset
SELECT user_id AS tom FROM who WHERE username = 'tom_becker' \gset

CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
-- Runs p_sql as a user (or signed out when null); returns the error's SQLSTATE, or 'ok'.
CREATE FUNCTION pg_temp.run_as(p_user uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE state text := 'ok';
BEGIN
  IF p_user IS NULL THEN
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
    EXECUTE 'SET LOCAL ROLE anon';
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
  END IF;
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    state := SQLSTATE;
  END;
  EXECUTE 'RESET ROLE';
  RETURN state;
END $$;

INSERT INTO public.vaults (id, user_id, name) VALUES ('00000000-0000-4000-8000-00000000f001', :'alex', 'pdf text vault');
INSERT INTO public.vault_publications (id, vault_id, title, created_by)
VALUES ('00000000-0000-4000-8000-00000000f002', '00000000-0000-4000-8000-00000000f001', 'A paper', :'alex'),
       ('00000000-0000-4000-8000-00000000f003', '00000000-0000-4000-8000-00000000f001', 'Another paper', :'alex');

-- As the API (service role)
INSERT INTO public.bibbi_pdf_texts (user_id, vault_publication_id, source, source_version, page_count, text_layer, pages, sections)
VALUES (:'alex', '00000000-0000-4000-8000-00000000f002', 'drive:file-1', '2026-12-01T00:00:00Z', 2, true,
        '["1 INTRODUCTION ...", "2 METHOD ..."]', '[{"id":"s1","title":"1 INTRODUCTION","pages":[1,1],"chars":18}]');
SELECT pg_temp.expect('the API can save a paper''s text',
  (SELECT page_count FROM public.bibbi_pdf_texts WHERE user_id = :'alex') = 2);
DO $$ BEGIN
  BEGIN
    INSERT INTO public.bibbi_pdf_texts (user_id, vault_publication_id, source, page_count, text_layer, pages, sections)
    VALUES ((SELECT user_id FROM who WHERE username = 'alex_chen'), '00000000-0000-4000-8000-00000000f002', 'drive:file-1', 1, true, '[]', '[]');
    RAISE EXCEPTION 'FAIL: a second row for the same user, paper and source was accepted';
  EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'ok - a second row for the same user, paper and source is refused';
  END;
END $$;

-- Nobody but the API
SELECT pg_temp.expect('signed out, nothing is readable or writable',
  pg_temp.run_as(NULL, 'SELECT * FROM public.bibbi_pdf_texts') = '42501'
  AND pg_temp.run_as(NULL, format('INSERT INTO public.bibbi_pdf_texts (user_id, vault_publication_id, source, page_count, text_layer, pages, sections) VALUES (%L, %L, %L, 1, true, %L, %L)', :'alex', '00000000-0000-4000-8000-00000000f003', 'x', '[]', '[]')) = '42501');
SELECT pg_temp.expect('a signed-in user can''t read even their own saved text, or write any',
  pg_temp.run_as(:'alex', 'SELECT * FROM public.bibbi_pdf_texts') = '42501'
  AND pg_temp.run_as(:'alex', format('INSERT INTO public.bibbi_pdf_texts (user_id, vault_publication_id, source, page_count, text_layer, pages, sections) VALUES (%L, %L, %L, 1, true, %L, %L)', :'alex', '00000000-0000-4000-8000-00000000f003', 'x', '[]', '[]')) = '42501'
  AND pg_temp.run_as(:'tom', 'DELETE FROM public.bibbi_pdf_texts') = '42501');

-- Gone with the paper, and with the account
INSERT INTO public.bibbi_pdf_texts (user_id, vault_publication_id, source, page_count, text_layer, pages, sections)
VALUES (:'alex', '00000000-0000-4000-8000-00000000f003', 'url:abc', 1, false, '[""]', '[]');
DELETE FROM public.vault_publications WHERE id = '00000000-0000-4000-8000-00000000f003';
SELECT pg_temp.expect('deleting the paper deletes its saved text',
  NOT EXISTS (SELECT 1 FROM public.bibbi_pdf_texts WHERE vault_publication_id = '00000000-0000-4000-8000-00000000f003'));
INSERT INTO auth.users (id, instance_id, aud, role, email, created_at, updated_at)
VALUES ('00000000-0000-4000-8000-00000000f0aa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pdf-texts@example.test', now(), now());
INSERT INTO public.bibbi_pdf_texts (user_id, vault_publication_id, source, page_count, text_layer, pages, sections)
VALUES ('00000000-0000-4000-8000-00000000f0aa', '00000000-0000-4000-8000-00000000f002', 'url:def', 1, true, '[]', '[]');
DELETE FROM auth.users WHERE id = '00000000-0000-4000-8000-00000000f0aa';
SELECT pg_temp.expect('deleting the account deletes its saved text',
  NOT EXISTS (SELECT 1 FROM public.bibbi_pdf_texts WHERE user_id = '00000000-0000-4000-8000-00000000f0aa'));

ROLLBACK;
