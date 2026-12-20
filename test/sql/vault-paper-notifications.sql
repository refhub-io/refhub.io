-- Notifications for papers added to and removed from a shared vault (#188), against the local
-- stack with test/seed.sh's users. Run with test/sql/run.sh. Everything rolls back.
--
-- alex owns vault V, shared with lin (editor) and sara (viewer). tom is a stranger.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT username, user_id FROM public.profiles WHERE username IN ('alex_chen', 'lin_zhou', 'sara_kessler', 'tom_becker');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 4 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
CREATE FUNCTION pg_temp.act_as(name text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', CASE WHEN name IS NULL THEN '' ELSE json_build_object('sub', pg_temp.uid(name), 'role', 'authenticated')::text END, true) $$;
CREATE TEMP TABLE v AS SELECT gen_random_uuid() AS id;
-- Who holds which paper notifications for V, as "username:type:count", sorted.
CREATE FUNCTION pg_temp.told() RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(x.line, ' ' ORDER BY x.line COLLATE "C"), '') FROM (
    SELECT w.username || ':' || replace(n.type, 'vault_publication_', '') || ':' || (n.data->>'count') AS line
    FROM public.notifications AS n JOIN who AS w USING (user_id)
    WHERE n.data->>'vault_id' = (SELECT id::text FROM v) AND n.type LIKE 'vault_publication_%') AS x $$;
CREATE FUNCTION pg_temp.message(name text) RETURNS text LANGUAGE sql AS $$
  SELECT message FROM public.notifications WHERE user_id = pg_temp.uid(name) AND data->>'vault_id' = (SELECT id::text FROM v) AND type LIKE 'vault_publication_%' $$;
CREATE FUNCTION pg_temp.clear() RETURNS void LANGUAGE sql AS $$ DELETE FROM public.notifications WHERE data->>'vault_id' = (SELECT id::text FROM v) $$;

UPDATE public.profiles SET display_name = 'Lin Zhou' WHERE user_id = pg_temp.uid('lin_zhou');
INSERT INTO public.vaults (id, name, user_id, visibility) SELECT id, 'notify V', pg_temp.uid('alex_chen'), 'private' FROM v;
INSERT INTO public.vault_shares (vault_id, shared_with_user_id, role, shared_by)
  SELECT id, pg_temp.uid(s.name), s.role::public.vault_permission, pg_temp.uid('alex_chen') FROM v, (VALUES ('lin_zhou', 'editor'), ('sara_kessler', 'viewer')) AS s(name, role);

SELECT pg_temp.act_as('lin_zhou');
INSERT INTO public.vault_publications (vault_id, title, created_by) SELECT id, 'First paper', pg_temp.uid('lin_zhou') FROM v;
SELECT pg_temp.expect('adding a paper tells the owner and the other members, not who added it: ' || pg_temp.told(),
  pg_temp.told() = 'alex_chen:added:1 sara_kessler:added:1');
SELECT pg_temp.expect('one paper is named: ' || pg_temp.message('alex_chen'), pg_temp.message('alex_chen') = 'Lin Zhou added "First paper" to "notify V"');

INSERT INTO public.vault_publications (vault_id, title, created_by) SELECT id, 'Bulk ' || i, pg_temp.uid('lin_zhou') FROM v, generate_series(1, 3) AS i;
INSERT INTO public.vault_publications (vault_id, title, created_by) SELECT id, 'One more', pg_temp.uid('lin_zhou') FROM v;
SELECT pg_temp.expect('more papers join the unread notification, in one statement or several: ' || pg_temp.told(),
  pg_temp.told() = 'alex_chen:added:5 sara_kessler:added:5');
SELECT pg_temp.expect('several papers are counted: ' || pg_temp.message('alex_chen'), pg_temp.message('alex_chen') = 'Lin Zhou added 5 papers to "notify V"');

UPDATE public.notifications SET read = true WHERE user_id = pg_temp.uid('alex_chen') AND type = 'vault_publication_added';
INSERT INTO public.vault_publications (vault_id, title, created_by) SELECT id, 'After reading', pg_temp.uid('lin_zhou') FROM v;
SELECT pg_temp.expect('a notification already read isn''t changed, a new one starts: ' || pg_temp.told(),
  pg_temp.told() = 'alex_chen:added:1 alex_chen:added:5 sara_kessler:added:6');

SELECT pg_temp.clear();
INSERT INTO public.vault_publications (vault_id, title, created_by) SELECT id, 'Old', pg_temp.uid('lin_zhou') FROM v;
UPDATE public.notifications SET created_at = now() - interval '2 hours' WHERE type = 'vault_publication_added' AND data->>'vault_id' = (SELECT id::text FROM v);
INSERT INTO public.vault_publications (vault_id, title, created_by) SELECT id, 'New', pg_temp.uid('lin_zhou') FROM v;
SELECT pg_temp.expect('after an hour a new notification starts: ' || pg_temp.told(),
  pg_temp.told() = 'alex_chen:added:1 alex_chen:added:1 sara_kessler:added:1 sara_kessler:added:1');

SELECT pg_temp.clear();
SELECT pg_temp.act_as('alex_chen');
DELETE FROM public.vault_publications WHERE vault_id = (SELECT id FROM v) AND title LIKE 'Bulk %';
SELECT pg_temp.expect('removing papers tells everyone but who removed them, whoever added them: ' || pg_temp.told(),
  pg_temp.told() = 'lin_zhou:removed:3 sara_kessler:removed:3');

SELECT pg_temp.clear();
SELECT pg_temp.act_as(NULL);
INSERT INTO public.vault_publications (vault_id, title, created_by) SELECT id, 'Through the API', pg_temp.uid('lin_zhou') FROM v;
SELECT pg_temp.expect('without a signed-in user, a paper''s creator is who added it: ' || pg_temp.told(),
  pg_temp.told() = 'alex_chen:added:1 sara_kessler:added:1');
SELECT pg_temp.clear();
DELETE FROM public.vault_publications WHERE vault_id = (SELECT id FROM v) AND title = 'Through the API';
SELECT pg_temp.expect('a removal by nobody in particular tells no one: ' || pg_temp.told(), pg_temp.told() = '');

SELECT pg_temp.act_as('lin_zhou');
UPDATE public.vault_publications SET notes = 'edited' WHERE vault_id = (SELECT id FROM v);
SELECT pg_temp.expect('an edit tells no one: ' || pg_temp.told(), pg_temp.told() = '');

UPDATE public.profiles SET display_name = NULL, username = NULL WHERE user_id = pg_temp.uid('lin_zhou');
INSERT INTO public.vault_publications (vault_id, title, created_by) SELECT id, 'Nameless', pg_temp.uid('lin_zhou') FROM v;
SELECT pg_temp.expect('someone without a name isn''t shown by email: ' || pg_temp.message('alex_chen'), pg_temp.message('alex_chen') = 'Someone added "Nameless" to "notify V"');

-- Members can edit their own notifications. Whatever one puts there must not cost the others theirs.
SELECT pg_temp.clear();
INSERT INTO public.vault_publications (vault_id, title, created_by) SELECT id, 'Before', pg_temp.uid('lin_zhou') FROM v;
UPDATE public.notifications SET data = data || '{"count": "junk"}' WHERE user_id = pg_temp.uid('sara_kessler') AND data->>'vault_id' = (SELECT id::text FROM v);
INSERT INTO public.vault_publications (vault_id, title, created_by) SELECT id, 'After', pg_temp.uid('lin_zhou') FROM v;
SELECT pg_temp.expect('a member''s broken notification doesn''t stop the others'': ' || pg_temp.told(),
  pg_temp.told() = 'alex_chen:added:2 sara_kessler:added:junk');

SELECT pg_temp.clear();
SELECT pg_temp.act_as('alex_chen');
DELETE FROM public.vaults WHERE id = (SELECT id FROM v);
SELECT pg_temp.expect('deleting a vault doesn''t report its papers as removed: ' || pg_temp.told(), pg_temp.told() = '');
ROLLBACK;
