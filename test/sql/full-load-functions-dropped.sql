-- The functions that loaded a whole library, vault or Codex topic are gone, and the helpers the
-- paging functions share with them stay (#295, 20261218000000_drop_full_load_functions.sql). The
-- paging functions' own tests (library-paging.sql, vault-paging.sql, codex-topic-paging.sql) show
-- they still work without them. Run with test/sql/run.sh. Everything rolls back.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;

CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;

SELECT pg_temp.expect('get_library, get_vault_content and get_codex_topic are dropped',
  to_regprocedure('public.get_library()') IS NULL
  AND to_regprocedure('public.get_vault_content(uuid)') IS NULL
  AND to_regprocedure('public.get_codex_topic(text)') IS NULL);
SELECT pg_temp.expect('the shared helpers stay',
  to_regprocedure('public.tag_links_for_papers(uuid[], uuid[])') IS NOT NULL
  AND to_regprocedure('public.relations_for_papers(uuid[])') IS NOT NULL
  AND to_regprocedure('public.codex_public_papers_mentioning(text)') IS NOT NULL);

ROLLBACK;
