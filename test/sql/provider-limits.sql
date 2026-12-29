-- Provider limits (supabase/migrations/…_provider_limits.sql), against the local stack. Run with
-- test/sql/run.sh. Everything rolls back.
--
-- take_semantic_scholar_slot() spaces Semantic Scholar calls; take_openalex_budget() and
-- take_semantic_scholar_rate_limit() no longer race on a bucket's first call; all three are the
-- service role's alone.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;

-- Slots: one per interval; a wait within the limit is booked, a longer one refused at once.
SELECT pg_temp.expect('the first call of a bucket goes at once',
  (SELECT allowed AND wait_ms = 0 FROM public.take_semantic_scholar_slot('test:slot', 1000, 1500)));
SELECT pg_temp.expect('the next one waits about an interval',
  (SELECT allowed AND wait_ms BETWEEN 900 AND 1000 FROM public.take_semantic_scholar_slot('test:slot', 1000, 1500)));
SELECT pg_temp.expect('one more would wait about two intervals, over the limit: refused, with the wait',
  (SELECT NOT allowed AND wait_ms BETWEEN 1900 AND 2000 FROM public.take_semantic_scholar_slot('test:slot', 1000, 1500)));
SELECT pg_temp.expect('a refused call books nothing: the slot after is still about two intervals away',
  (SELECT NOT allowed AND wait_ms BETWEEN 1900 AND 2000 FROM public.take_semantic_scholar_slot('test:slot', 1000, 1500)));
SELECT pg_temp.expect('buckets are independent',
  (SELECT allowed AND wait_ms = 0 FROM public.take_semantic_scholar_slot('test:other', 1000, 1500)));
UPDATE public.semantic_scholar_pacing_state SET next_slot_at = clock_timestamp() - interval '5 seconds' WHERE bucket_key = 'test:slot';
SELECT pg_temp.expect('a slot in the past is now',
  (SELECT allowed AND wait_ms = 0 FROM public.take_semantic_scholar_slot('test:slot', 1000, 1500)));

-- First calls: the row is made before it's locked (the old code inserted after finding none).
SELECT pg_temp.expect('the budget works on a bucket with no row yet',
  (SELECT allowed AND spent_usd = 0.25 FROM public.take_openalex_budget('test:budget', 0.25, 1)));
SELECT pg_temp.expect('and keeps counting',
  (SELECT allowed AND spent_usd = 0.5 FROM public.take_openalex_budget('test:budget', 0.25, 1)));
SELECT pg_temp.expect('a cost over the budget is refused, the spend kept',
  (SELECT NOT allowed AND spent_usd = 0.5 FROM public.take_openalex_budget('test:budget', 0.75, 1)));
SELECT pg_temp.expect('the rate limit works on a bucket with no row yet',
  (SELECT allowed FROM public.take_semantic_scholar_rate_limit('test:rate', 2, 60000)));
SELECT pg_temp.expect('then counts to its maximum',
  (SELECT allowed FROM public.take_semantic_scholar_rate_limit('test:rate', 2, 60000)));
SELECT pg_temp.expect('and refuses past it, with a wait',
  (SELECT NOT allowed AND retry_after_seconds BETWEEN 1 AND 60 FROM public.take_semantic_scholar_rate_limit('test:rate', 2, 60000)));

-- Two first calls at once can't happen in one session: pin that both make the row before locking it.
SELECT pg_temp.expect('budget and rate limit insert ON CONFLICT DO NOTHING before SELECT … FOR UPDATE',
  pg_get_functiondef('public.take_openalex_budget(text, numeric, numeric)'::regprocedure) ~* 'ON CONFLICT \(bucket_key\) DO NOTHING[\s\S]*FOR UPDATE'
  AND pg_get_functiondef('public.take_semantic_scholar_rate_limit(text, integer, integer)'::regprocedure) ~* 'ON CONFLICT \(bucket_key\) DO NOTHING[\s\S]*FOR UPDATE');

-- The service role's alone: signed out or in, nobody calls them through /rpc.
SELECT pg_temp.expect('anon and authenticated may not call any of them',
  NOT has_function_privilege('anon', 'public.take_semantic_scholar_slot(text, integer, integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.take_semantic_scholar_slot(text, integer, integer)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.take_openalex_budget(text, numeric, numeric)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.take_openalex_budget(text, numeric, numeric)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.take_semantic_scholar_rate_limit(text, integer, integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.take_semantic_scholar_rate_limit(text, integer, integer)', 'EXECUTE'));
SELECT pg_temp.expect('the service role may',
  has_function_privilege('service_role', 'public.take_semantic_scholar_slot(text, integer, integer)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.take_openalex_budget(text, numeric, numeric)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.take_semantic_scholar_rate_limit(text, integer, integer)', 'EXECUTE'));
SELECT pg_temp.expect('their tables: RLS on, no policy, no grants to anon or authenticated',
  (SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.semantic_scholar_pacing_state'::regclass, 'public.openalex_budget_state'::regclass, 'public.semantic_scholar_rate_limit_state'::regclass))
  AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename IN ('semantic_scholar_pacing_state', 'openalex_budget_state', 'semantic_scholar_rate_limit_state'))
  AND NOT has_table_privilege('anon', 'public.openalex_budget_state', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.semantic_scholar_pacing_state', 'SELECT'));
ROLLBACK;
