-- Notifications about shares, favorites, forks and access requests, against the local stack with
-- test/seed.sh's users: no one's email in them, and one for an approved request, not two. Run with
-- test/sql/run.sh. Everything rolls back.
--
-- alex owns vault V. lin has neither a display name nor a username, and tom has only a username.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT username AS name, user_id FROM public.profiles WHERE username IN ('alex_chen', 'lin_zhou', 'sara_kessler', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 4 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE FUNCTION pg_temp.uid(p_name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE name = p_name $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
CREATE TEMP TABLE v AS SELECT gen_random_uuid() AS id, gen_random_uuid() AS fork_id;
-- What someone was told about V, as "type: message", and nothing left for the next check.
CREATE FUNCTION pg_temp.told(p_name text) RETURNS text LANGUAGE sql AS $$
  WITH gone AS (DELETE FROM public.notifications WHERE user_id = pg_temp.uid(p_name) AND data->>'vault_id' = (SELECT id::text FROM v) RETURNING type, message)
  SELECT COALESCE(string_agg(type || ': ' || message, ' | ' ORDER BY type), '') FROM gone $$;

UPDATE public.profiles SET display_name = 'Alex Chen' WHERE user_id = pg_temp.uid('alex_chen');
UPDATE public.profiles SET display_name = NULL, username = NULL WHERE user_id = pg_temp.uid('lin_zhou');
UPDATE public.profiles SET display_name = '' WHERE user_id = pg_temp.uid('tom_becker');
INSERT INTO public.vaults (id, name, user_id, visibility) SELECT id, 'note V', pg_temp.uid('alex_chen'), 'public' FROM v;
INSERT INTO public.vaults (id, name, user_id, visibility) SELECT fork_id, 'note V fork', pg_temp.uid('lin_zhou'), 'private' FROM v;

INSERT INTO public.vault_favorites (vault_id, user_id) SELECT id, pg_temp.uid('lin_zhou') FROM v;
SELECT pg_temp.expect('a favorite by someone without a name doesn''t show their email', t = 'vault_favorited: Someone favorited your vault "note V"') FROM pg_temp.told('alex_chen') AS t;
INSERT INTO public.vault_favorites (vault_id, user_id) SELECT id, pg_temp.uid('tom_becker') FROM v;
SELECT pg_temp.expect('a username stands in for a missing display name', t = 'vault_favorited: tom_becker favorited your vault "note V"') FROM pg_temp.told('alex_chen') AS t;
INSERT INTO public.vault_forks (original_vault_id, forked_vault_id, forked_by) SELECT id, fork_id, pg_temp.uid('lin_zhou') FROM v;
SELECT pg_temp.expect('nor does a fork', t = 'vault_forked: Someone forked your vault "note V"') FROM pg_temp.told('alex_chen') AS t;
INSERT INTO public.vault_shares (vault_id, shared_with_user_id, role, shared_by) SELECT id, pg_temp.uid('tom_becker'), 'viewer', pg_temp.uid('lin_zhou') FROM v;
SELECT pg_temp.expect('nor does a share', t = 'vault_shared: Someone shared "note V" with you') FROM pg_temp.told('tom_becker') AS t;
INSERT INTO public.vault_access_requests (vault_id, requester_id) SELECT id, pg_temp.uid('lin_zhou') FROM v;
SELECT pg_temp.expect('nor does an access request sent without one', t = 'vault_access_requested: Someone requested access to "note V"') FROM pg_temp.told('alex_chen') AS t;

-- Approving, as the app does it: the share first, then the request's status.
INSERT INTO public.vault_access_requests (vault_id, requester_id, requester_name) SELECT id, pg_temp.uid('sara_kessler'), 'Sara' FROM v;
INSERT INTO public.vault_shares (vault_id, shared_with_user_id, role, shared_by) SELECT id, pg_temp.uid('sara_kessler'), 'viewer', pg_temp.uid('alex_chen') FROM v;
SELECT pg_temp.expect('a share is announced at once, request or not',
  (SELECT count(*) = 1 FROM public.notifications WHERE user_id = pg_temp.uid('sara_kessler') AND type = 'vault_shared' AND data->>'vault_id' = (SELECT id::text FROM v)));
UPDATE public.vault_access_requests SET status = 'approved' WHERE vault_id = (SELECT id FROM v) AND requester_id = pg_temp.uid('sara_kessler');
SELECT pg_temp.expect('an approved request is announced once: ' || t, t = 'vault_access_approved: Your request to access "note V" was approved') FROM pg_temp.told('sara_kessler') AS t;

UPDATE public.vault_access_requests SET status = 'approved' WHERE vault_id = (SELECT id FROM v) AND requester_id = pg_temp.uid('lin_zhou');
SELECT pg_temp.expect('an approval without a share before it is announced too', t = 'vault_access_approved: Your request to access "note V" was approved') FROM pg_temp.told('lin_zhou') AS t;
UPDATE public.vault_access_requests SET status = 'rejected' WHERE vault_id = (SELECT id FROM v) AND requester_id = pg_temp.uid('lin_zhou');
SELECT pg_temp.expect('so is a rejection', t = 'vault_access_rejected: Your request to access "note V" was rejected') FROM pg_temp.told('lin_zhou') AS t;
ROLLBACK;
