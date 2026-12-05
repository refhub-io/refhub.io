-- vault_publications.authors defaults to an empty list, against the local stack with test/seed.sh's
-- users. Run with test/sql/run.sh. Everything rolls back.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT user_id FROM public.profiles WHERE username = 'alex_chen';
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 1 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
SELECT id AS vault_id FROM public.vaults WHERE user_id = (SELECT user_id FROM who) ORDER BY name LIMIT 1 \gset

CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;

SELECT pg_temp.expect('vault_publications.authors defaults to an empty list',
  (SELECT column_default FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'vault_publications' AND column_name = 'authors') = '''{}''::text[]');

SELECT pg_temp.expect('no vault copy has NULL authors',
  NOT EXISTS (SELECT 1 FROM public.vault_publications WHERE authors IS NULL));

-- A copy created through the app's RPC without authors, as alex in his own vault
SELECT user_id AS alex FROM who \gset
SELECT set_config('request.jwt.claim.sub', :'alex', true);
SELECT set_config('request.jwt.claims', json_build_object('sub', :'alex', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
SELECT (public.create_vault_publication(:'vault_id', '{"title": "authors default test"}'))->'publication'->>'id' AS new_id \gset
RESET ROLE;
SELECT pg_temp.expect('a copy created without authors gets an empty list',
  (SELECT authors FROM public.vault_publications WHERE id = :'new_id') = '{}'::text[]);

-- The backfill keeps updated_by, with the trigger switched back on afterwards
UPDATE public.vault_publications SET authors = NULL WHERE id = :'new_id';
UPDATE public.vault_publications SET updated_by = (SELECT user_id FROM who) WHERE id = :'new_id';
ALTER TABLE public.vault_publications DISABLE TRIGGER vault_publications_set_updated_by;
UPDATE public.vault_publications SET authors = '{}'::text[] WHERE authors IS NULL;
ALTER TABLE public.vault_publications ENABLE TRIGGER vault_publications_set_updated_by;
SELECT pg_temp.expect('the backfill fills NULL authors and keeps updated_by',
  (SELECT authors = '{}'::text[] AND updated_by = (SELECT user_id FROM who) FROM public.vault_publications WHERE id = :'new_id'));
SELECT pg_temp.expect('the updated_by trigger is on again',
  (SELECT tgenabled <> 'D' FROM pg_trigger WHERE tgname = 'vault_publications_set_updated_by'));

ROLLBACK;
