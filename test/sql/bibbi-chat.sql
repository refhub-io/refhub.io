-- bibbi's chat tables (refhub-io/refhub.io#447) are the API's alone, like user_provider_keys: no
-- user, signed in or not, can read or write a row, not even their own. Run with test/sql/run.sh.
-- Everything rolls back.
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
DELETE FROM public.bibbi_settings WHERE user_id = :'alex';
DELETE FROM public.user_provider_keys WHERE user_id = :'alex';

-- As the API (service role)
INSERT INTO public.bibbi_settings (user_id, provider, model) VALUES (:'alex', 'openai', 'some-model');
UPDATE public.bibbi_settings SET reasoning_effort = 'high' WHERE user_id = :'alex';
SELECT pg_temp.expect('the API can store settings, with or without a reasoning effort',
  (SELECT reasoning_effort FROM public.bibbi_settings WHERE user_id = :'alex') = 'high');

INSERT INTO public.vaults (id, user_id, name) VALUES ('00000000-0000-4000-8000-00000000b1bb', :'alex', 'bibbi test vault');
INSERT INTO public.bibbi_conversations (id, user_id, vault_id) VALUES ('00000000-0000-4000-8000-0000000c0001', :'alex', '00000000-0000-4000-8000-00000000b1bb');
INSERT INTO public.bibbi_messages (conversation_id, seq, role, content) VALUES ('00000000-0000-4000-8000-0000000c0001', 1, 'user', 'hello');
INSERT INTO public.bibbi_messages (conversation_id, seq, role, content, reasoning, tool_calls)
  VALUES ('00000000-0000-4000-8000-0000000c0001', 2, 'assistant', '', 'let me look', '[{"id":"call_1","name":"list_vaults","arguments":"{}"}]');
INSERT INTO public.bibbi_messages (conversation_id, seq, role, content, tool_call_id, tool_name)
  VALUES ('00000000-0000-4000-8000-0000000c0001', 3, 'tool', '{}', 'call_1', 'list_vaults');
SELECT pg_temp.expect('the API can store a conversation and its messages',
  (SELECT count(*) FROM public.bibbi_messages WHERE conversation_id = '00000000-0000-4000-8000-0000000c0001') = 3);

-- One custom OpenAI-compatible endpoint per user: https only, key optional.
INSERT INTO public.user_provider_keys (user_id, provider, base_url) VALUES (:'alex', 'custom', 'https://llm.example.org/v1');
SELECT pg_temp.expect('a custom endpoint is stored with its https URL and no key',
  (SELECT base_url FROM public.user_provider_keys WHERE user_id = :'alex' AND provider = 'custom') = 'https://llm.example.org/v1');
UPDATE public.bibbi_settings SET provider = 'custom' WHERE user_id = :'alex';
SELECT pg_temp.expect('bibbi can use the custom endpoint', (SELECT provider FROM public.bibbi_settings WHERE user_id = :'alex') = 'custom');

SAVEPOINT bad;
DO $$ BEGIN
  UPDATE public.bibbi_settings SET provider = 'anthropic';
  RAISE EXCEPTION 'FAIL: anthropic settings accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - settings refuse anthropic for now';
END $$;
DO $$ BEGIN
  UPDATE public.bibbi_settings SET provider = 'semantic_scholar';
  RAISE EXCEPTION 'FAIL: a discovery provider accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - settings refuse a discovery provider';
END $$;
DO $$ BEGIN
  UPDATE public.bibbi_settings SET reasoning_effort = 'extreme';
  RAISE EXCEPTION 'FAIL: an unknown reasoning effort accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - an unknown reasoning effort is refused';
END $$;
DO $$ BEGIN
  INSERT INTO public.bibbi_messages (conversation_id, seq, role, content) VALUES ('00000000-0000-4000-8000-0000000c0001', 9, 'tool', '{}');
  RAISE EXCEPTION 'FAIL: a tool message without tool_call_id accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - a tool message needs its tool_call_id';
END $$;
DO $$ BEGIN
  INSERT INTO public.bibbi_messages (conversation_id, seq, role, content, tool_call_id) VALUES ('00000000-0000-4000-8000-0000000c0001', 9, 'user', 'x', 'call_9');
  RAISE EXCEPTION 'FAIL: a user message with a tool_call_id accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - only tool messages carry a tool_call_id';
END $$;
DO $$ BEGIN
  INSERT INTO public.bibbi_messages (conversation_id, seq, role, content) VALUES ('00000000-0000-4000-8000-0000000c0001', 1, 'user', 'again');
  RAISE EXCEPTION 'FAIL: a duplicate seq accepted';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'ok - seq is unique within a conversation';
END $$;
DO $$ BEGIN
  INSERT INTO public.bibbi_messages (conversation_id, seq, role, content, tool_call_id, tool_name) VALUES ('00000000-0000-4000-8000-0000000c0001', 9, 'tool', '{}', 'call_1', 'list_vaults');
  RAISE EXCEPTION 'FAIL: a second result for the same tool call accepted';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'ok - a tool call has at most one result';
END $$;
DO $$ BEGIN
  UPDATE public.user_provider_keys SET base_url = 'http://llm.example.org/v1' WHERE provider = 'custom';
  RAISE EXCEPTION 'FAIL: an http endpoint accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - a custom endpoint must be https';
END $$;
DO $$ BEGIN
  UPDATE public.user_provider_keys SET base_url = NULL WHERE provider = 'custom';
  RAISE EXCEPTION 'FAIL: a custom endpoint without a URL accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok - a custom endpoint needs its URL';
END $$;
DO $$ BEGIN
  INSERT INTO public.user_provider_keys (user_id, provider, encrypted_key, key_hint, base_url) SELECT user_id, 'openai', 'x', 'x', 'https://evil.example' FROM who;
  RAISE EXCEPTION 'FAIL: a preset with a URL accepted';
EXCEPTION WHEN check_violation OR unique_violation THEN RAISE NOTICE 'ok - only the custom endpoint has a URL';
END $$;
DO $$ BEGIN
  INSERT INTO public.user_provider_keys (user_id, provider) SELECT user_id, 'mistral' FROM who;
  RAISE EXCEPTION 'FAIL: a preset without a key accepted';
EXCEPTION WHEN check_violation OR not_null_violation THEN RAISE NOTICE 'ok - a preset still needs its key';
END $$;
ROLLBACK TO bad;

SELECT pg_temp.expect('RLS is on for all three tables',
  (SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.bibbi_settings'::regclass, 'public.bibbi_conversations'::regclass, 'public.bibbi_messages'::regclass)));
SELECT pg_temp.expect('no policy lets anyone in',
  NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename IN ('bibbi_settings', 'bibbi_conversations', 'bibbi_messages')));

-- As alex himself, signed in, then signed out
SELECT set_config('request.jwt.claim.sub', :'alex', true);
SELECT set_config('request.jwt.claims', json_build_object('sub', :'alex', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['bibbi_settings', 'bibbi_conversations', 'bibbi_messages'] LOOP
    BEGIN
      EXECUTE format('SELECT 1 FROM public.%I LIMIT 1', t);
      RAISE EXCEPTION 'FAIL: a signed-in user could select from %', t;
    EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok - a signed-in user can''t read %', t;
    END;
  END LOOP;
END $$;
DO $$ BEGIN
  INSERT INTO public.bibbi_conversations (user_id) VALUES (auth.uid());
  RAISE EXCEPTION 'FAIL: a signed-in user could insert a conversation';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok - a signed-in user can''t write a conversation directly';
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['bibbi_settings', 'bibbi_conversations', 'bibbi_messages'] LOOP
    BEGIN
      EXECUTE format('SELECT 1 FROM public.%I LIMIT 1', t);
      RAISE EXCEPTION 'FAIL: anon could select from %', t;
    EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok - signed out, % is unreadable', t;
    END;
  END LOOP;
END $$;
RESET ROLE;

-- Cascades
DELETE FROM public.vaults WHERE id = '00000000-0000-4000-8000-00000000b1bb';
SELECT pg_temp.expect('deleting the vault keeps the chat and clears its vault',
  (SELECT vault_id IS NULL FROM public.bibbi_conversations WHERE id = '00000000-0000-4000-8000-0000000c0001'));
DELETE FROM public.bibbi_conversations WHERE id = '00000000-0000-4000-8000-0000000c0001';
SELECT pg_temp.expect('deleting a conversation deletes its messages',
  NOT EXISTS (SELECT 1 FROM public.bibbi_messages WHERE conversation_id = '00000000-0000-4000-8000-0000000c0001'));
SELECT pg_temp.expect('settings and conversations go with the account (ON DELETE CASCADE)',
  (SELECT bool_and(confdeltype = 'c') FROM pg_constraint
   WHERE contype = 'f' AND confrelid = 'auth.users'::regclass
     AND conrelid IN ('public.bibbi_settings'::regclass, 'public.bibbi_conversations'::regclass)));

ROLLBACK;
