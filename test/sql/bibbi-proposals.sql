-- bibbi's proposals (refhub-io/refhub.io#447): changes bibbi suggests, which run only when the user
-- approves them through the API. Like the chat tables, the table is the API's alone: no user, signed
-- in or not, can read or write a row, not even their own. Run with test/sql/run.sh. Rolls back.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE TEMP TABLE who AS SELECT user_id FROM public.profiles WHERE username = 'alex_chen';
DO $$ BEGIN IF (SELECT count(*) FROM who) <> 1 THEN RAISE EXCEPTION 'run test/seed.sh first'; END IF; END $$;
SELECT user_id AS alex FROM who \gset

CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;

-- Start from no bibbi data for alex (rolled back like everything else).
DELETE FROM public.bibbi_conversations WHERE user_id = :'alex';

INSERT INTO public.vaults (id, user_id, name) VALUES ('00000000-0000-4000-8000-00000000b2bb', :'alex', 'bibbi proposals vault');
INSERT INTO public.bibbi_conversations (id, user_id, vault_id) VALUES ('00000000-0000-4000-8000-0000000c0002', :'alex', '00000000-0000-4000-8000-00000000b2bb');

-- As the API (service role)
INSERT INTO public.bibbi_proposals (user_id, conversation_id, tool_call_id, kind, vault_id, payload, summary)
  VALUES (:'alex', '00000000-0000-4000-8000-0000000c0002', 'call_1', 'tags', '00000000-0000-4000-8000-00000000b2bb',
          '{"item_id":"x","add":["maps"]}', 'tags: +maps on a paper');
SELECT pg_temp.expect('the API stores a proposal, pending until the user decides',
  (SELECT status = 'pending' AND decided_at IS NULL FROM public.bibbi_proposals WHERE tool_call_id = 'call_1'));
INSERT INTO public.bibbi_proposals (user_id, conversation_id, tool_call_id, kind, payload, summary)
  VALUES (:'alex', '00000000-0000-4000-8000-0000000c0002', 'call_2', 'inbox', '{"doi":"10.1/x"}', 'inbox: 10.1/x');
INSERT INTO public.bibbi_proposals (user_id, conversation_id, tool_call_id, kind, vault_id, payload, summary)
  VALUES (:'alex', '00000000-0000-4000-8000-0000000c0002', 'call_3', 'paper_state', '00000000-0000-4000-8000-00000000b2bb', '{"all":true,"reading_state":"read"}', 'mark all papers as read');
SELECT pg_temp.expect('an inbox proposal has no vault; a paper-state one has one',
  (SELECT count(*) FROM public.bibbi_proposals WHERE conversation_id = '00000000-0000-4000-8000-0000000c0002' AND kind IN ('tags','inbox','paper_state')) = 3);
INSERT INTO public.bibbi_proposals (user_id, conversation_id, tool_call_id, kind, vault_id, payload, summary)
  VALUES (:'alex', '00000000-0000-4000-8000-0000000c0002', 'call_4', 'sections', '00000000-0000-4000-8000-00000000b2bb', '{"sections":[]}', 'sections in a vault');
INSERT INTO public.bibbi_proposals (user_id, conversation_id, tool_call_id, kind, vault_id, payload, summary)
  VALUES (:'alex', '00000000-0000-4000-8000-0000000c0002', 'call_5', 'visibility', '00000000-0000-4000-8000-00000000b2bb', '{"visibility":"public"}', 'make a vault public');
SELECT pg_temp.expect('curated sections and visibility can be proposed, each for a vault',
  (SELECT count(*) FROM public.bibbi_proposals WHERE kind IN ('sections', 'visibility') AND vault_id IS NOT NULL) = 2);
DO $$ BEGIN
  INSERT INTO public.bibbi_proposals (user_id, conversation_id, tool_call_id, kind, payload, summary)
    VALUES ((SELECT user_id FROM who), '00000000-0000-4000-8000-0000000c0002', 'call_z', 'visibility', '{}', 'x');
  RAISE EXCEPTION 'FAIL: a visibility proposal without a vault accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - a visibility proposal needs its vault';
END $$;
UPDATE public.bibbi_proposals SET status = 'approved', decided_at = now(), result = '{"ok":true}' WHERE tool_call_id = 'call_1';
SELECT pg_temp.expect('a decision is recorded with its time and result',
  (SELECT status = 'approved' AND decided_at IS NOT NULL FROM public.bibbi_proposals WHERE tool_call_id = 'call_1'));

DO $$ BEGIN
  INSERT INTO public.bibbi_proposals (user_id, conversation_id, tool_call_id, kind, vault_id, payload, summary)
    VALUES ((SELECT user_id FROM who), '00000000-0000-4000-8000-0000000c0002', 'call_x', 'inbox', '00000000-0000-4000-8000-00000000b2bb', '{}', 'x');
  RAISE EXCEPTION 'FAIL: an inbox proposal with a vault accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - an inbox proposal can''t name a vault';
END $$;
DO $$ BEGIN
  INSERT INTO public.bibbi_proposals (user_id, conversation_id, tool_call_id, kind, payload, summary)
    VALUES ((SELECT user_id FROM who), '00000000-0000-4000-8000-0000000c0002', 'call_x', 'note', '{}', 'x');
  RAISE EXCEPTION 'FAIL: a note proposal without a vault accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - every other kind needs its vault';
END $$;
DO $$ BEGIN
  INSERT INTO public.bibbi_proposals (user_id, conversation_id, tool_call_id, kind, vault_id, payload, summary)
    VALUES ((SELECT user_id FROM who), '00000000-0000-4000-8000-0000000c0002', 'call_x', 'delete_vault', '00000000-0000-4000-8000-00000000b2bb', '{}', 'x');
  RAISE EXCEPTION 'FAIL: an unknown kind accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - an unknown kind is refused';
END $$;
DO $$ BEGIN
  UPDATE public.bibbi_proposals SET status = 'done' WHERE tool_call_id = 'call_2';
  RAISE EXCEPTION 'FAIL: an unknown status accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - an unknown status is refused';
END $$;
DO $$ BEGIN
  INSERT INTO public.bibbi_proposals (user_id, conversation_id, tool_call_id, kind, payload, summary)
    VALUES ((SELECT user_id FROM who), '00000000-0000-4000-8000-0000000c0002', 'call_2', 'inbox', '{}', 'again');
  RAISE EXCEPTION 'FAIL: a second proposal for one tool call accepted';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'ok - one proposal per tool call';
END $$;
DO $$ BEGIN
  INSERT INTO public.bibbi_proposals (user_id, conversation_id, tool_call_id, kind, payload, summary)
    VALUES ((SELECT user_id FROM who), '00000000-0000-4000-8000-0000000c0002', 'call_y', 'inbox', '{}', '');
  RAISE EXCEPTION 'FAIL: an empty summary accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - a proposal needs a summary';
END $$;
DO $$ BEGIN
  INSERT INTO public.bibbi_proposals (user_id, conversation_id, tool_call_id, kind, payload, summary)
    VALUES ((SELECT user_id FROM who), '00000000-0000-4000-8000-0000000c0002', 'call_z', 'inbox', '{}', repeat('x', 301));
  RAISE EXCEPTION 'FAIL: a 301-character summary accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - a summary is at most 300 characters';
END $$;

SELECT pg_temp.expect('RLS is on and there are no policies: only the API reads or writes proposals',
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.bibbi_proposals'::regclass)
  AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'bibbi_proposals'));

-- As alex himself, signed in, then signed out
SELECT set_config('request.jwt.claim.sub', :'alex', true);
SELECT set_config('request.jwt.claims', json_build_object('sub', :'alex', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM 1 FROM public.bibbi_proposals LIMIT 1;
  RAISE EXCEPTION 'FAIL: a signed-in user could read proposals';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok - a signed-in user can''t read proposals, even their own';
END $$;
DO $$ BEGIN
  UPDATE public.bibbi_proposals SET status = 'approved';
  RAISE EXCEPTION 'FAIL: a signed-in user could approve directly';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok - a signed-in user can''t approve a proposal directly';
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
  PERFORM 1 FROM public.bibbi_proposals LIMIT 1;
  RAISE EXCEPTION 'FAIL: anon could read proposals';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok - signed out, proposals are unreadable';
END $$;
RESET ROLE;

-- Cascades
DELETE FROM public.bibbi_conversations WHERE id = '00000000-0000-4000-8000-0000000c0002';
SELECT pg_temp.expect('deleting a conversation deletes its proposals (so the 7-day cleanup removes them)',
  NOT EXISTS (SELECT 1 FROM public.bibbi_proposals WHERE conversation_id = '00000000-0000-4000-8000-0000000c0002'));
SELECT pg_temp.expect('proposals go with the account and with their vault (ON DELETE CASCADE)',
  (SELECT bool_and(confdeltype = 'c') FROM pg_constraint
   WHERE contype = 'f' AND conrelid = 'public.bibbi_proposals'::regclass));

ROLLBACK;
