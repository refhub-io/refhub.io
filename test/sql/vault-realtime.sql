-- Live changes per vault (#259), against the local stack with test/seed.sh's users: which vault
-- topics a tag link or relation change is sent to, and who may receive a topic. Run with
-- test/sql/run.sh. Everything rolls back.
--
-- alex owns vaults V1 and V2, both holding paper K; V1 is shared with lin (viewer). sara is a stranger.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT p.username, p.user_id FROM public.profiles AS p WHERE p.username IN ('alex_chen', 'lin_zhou', 'sara_kessler');
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 3 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql AS $$ SELECT user_id FROM who WHERE username = name $$;
CREATE FUNCTION pg_temp.fx(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM fx WHERE name = n $$;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;
-- The topics and events sent since the mark, as "vault-name:EVENT:table", sorted.
CREATE TEMP TABLE mark (at timestamp);
CREATE FUNCTION pg_temp.sent() RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(x.line, ' ' ORDER BY x.line COLLATE "C"), '')
  FROM (SELECT COALESCE((SELECT f.name FROM fx f WHERE 'vault:' || f.id = m.topic), m.topic) || ':' || m.event || ':' || (m.payload->>'table') AS line
        FROM realtime.messages AS m WHERE m.inserted_at >= (SELECT at FROM mark) AND m.topic LIKE 'vault:%') AS x $$;
CREATE FUNCTION pg_temp.mark() RETURNS void LANGUAGE sql AS $$ DELETE FROM mark; INSERT INTO mark VALUES (clock_timestamp() AT TIME ZONE 'UTC') $$;

DO $$
DECLARE alex uuid := pg_temp.uid('alex_chen'); lin uuid := pg_temp.uid('lin_zhou'); k uuid; v uuid; v2 uuid; cv uuid; cv2 uuid; other uuid; t uuid;
BEGIN
  INSERT INTO public.publications (user_id, title) VALUES (alex, 'Realtime paper') RETURNING id INTO k;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('rt V', alex, 'private') RETURNING id INTO v;
  INSERT INTO public.vaults (name, user_id, visibility) VALUES ('rt V2', alex, 'private') RETURNING id INTO v2;
  INSERT INTO public.vault_shares (vault_id, shared_with_user_id, role, shared_by) VALUES (v, lin, 'viewer', alex);
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, created_by) VALUES (v, k, 'Realtime paper', alex) RETURNING id INTO cv;
  INSERT INTO public.vault_publications (vault_id, original_publication_id, title, created_by) VALUES (v2, k, 'Realtime paper', alex) RETURNING id INTO cv2;
  INSERT INTO public.vault_publications (vault_id, title, created_by) VALUES (v2, 'Another paper', alex) RETURNING id INTO other;
  INSERT INTO public.tags (name, user_id, vault_id) VALUES ('rt tag', alex, v) RETURNING id INTO t;
  INSERT INTO fx VALUES ('K', k), ('V1', v), ('V2', v2), ('copy V1', cv), ('copy V2', cv2), ('other', other), ('tag', t);
END $$;
GRANT SELECT ON fx, who, mark TO authenticated;

SELECT pg_temp.mark();
INSERT INTO public.publication_tags (vault_publication_id, tag_id) VALUES (pg_temp.fx('copy V1'), pg_temp.fx('tag'));
SELECT pg_temp.expect('tagging a vault''s paper is sent to that vault only: ' || pg_temp.sent(), pg_temp.sent() = 'V1:INSERT:publication_tags');

SELECT pg_temp.mark();
DELETE FROM public.publication_tags WHERE vault_publication_id = pg_temp.fx('copy V1');
SELECT pg_temp.expect('untagging it too, as a delete: ' || pg_temp.sent(), pg_temp.sent() = 'V1:DELETE:publication_tags');

SELECT pg_temp.mark();
INSERT INTO public.publication_tags (publication_id, tag_id) VALUES (pg_temp.fx('K'), pg_temp.fx('tag'));
SELECT pg_temp.expect('tagging a canonical paper is sent to every vault holding it: ' || pg_temp.sent(), pg_temp.sent() = 'V1:INSERT:publication_tags V2:INSERT:publication_tags');

SELECT pg_temp.mark();
INSERT INTO public.publication_relations (publication_id, related_publication_id, relation_type, created_by)
VALUES (pg_temp.fx('copy V1'), pg_temp.fx('other'), 'cites', pg_temp.uid('alex_chen'));
SELECT pg_temp.expect('a relation is sent to both its papers'' vaults: ' || pg_temp.sent(), pg_temp.sent() = 'V1:INSERT:publication_relations V2:INSERT:publication_relations');

SELECT pg_temp.expect('the payload carries the row',
  (SELECT m.payload->'record'->>'relation_type' = 'cites' AND m.payload->>'operation' = 'INSERT' AND m.private
   FROM realtime.messages AS m WHERE m.topic = 'vault:' || pg_temp.fx('V1') AND m.payload->>'table' = 'publication_relations' ORDER BY m.inserted_at DESC LIMIT 1));

SELECT pg_temp.mark();
DELETE FROM public.vault_publications WHERE id = pg_temp.fx('copy V1');
SELECT pg_temp.expect('deleting a paper takes its links and relations with it, without errors: ' || pg_temp.sent(), true);

-- Who may receive a topic. The Realtime server checks this policy with realtime.topic() set.
CREATE FUNCTION pg_temp.can_receive(p_user text, p_topic text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE seen boolean;
BEGIN
  INSERT INTO realtime.messages (topic, extension, payload, event, private) VALUES (p_topic, 'broadcast', '{}', 'probe', true);
  PERFORM set_config('request.jwt.claim.sub', COALESCE(pg_temp.uid(p_user)::text, ''), true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  PERFORM set_config('realtime.topic', p_topic, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT EXISTS (SELECT 1 FROM realtime.messages WHERE topic = p_topic AND event = 'probe') INTO seen;
  EXECUTE 'RESET ROLE';
  RETURN seen;
END $$;
SELECT pg_temp.expect('the vault''s owner receives its topic', pg_temp.can_receive('alex_chen', 'vault:' || pg_temp.fx('V1')));
SELECT pg_temp.expect('a member with a viewer share does', pg_temp.can_receive('lin_zhou', 'vault:' || pg_temp.fx('V1')));
SELECT pg_temp.expect('a stranger doesn''t', NOT pg_temp.can_receive('sara_kessler', 'vault:' || pg_temp.fx('V1')));
SELECT pg_temp.expect('nor a member, for the owner''s other vault', NOT pg_temp.can_receive('lin_zhou', 'vault:' || pg_temp.fx('V2')));
SELECT pg_temp.expect('a topic that isn''t a vault is refused, not an error', NOT pg_temp.can_receive('alex_chen', 'vault:not-a-uuid'));
ROLLBACK;
