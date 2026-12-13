-- take_api_rate_limit and api_rate_limit_state (refhub-io/.netlify#70) are the API's alone: the
-- service role counts requests; no user, signed in or not, can call the function or touch the
-- table. Run with test/sql/run.sh. Everything rolls back.
\set ON_ERROR_STOP 1
\set QUIET 1
BEGIN;
CREATE FUNCTION pg_temp.expect(p_name text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', p_name; END IF;
  RAISE NOTICE 'ok - %', p_name;
END $$;

-- As the API (service role): three requests against a limit of two, in a one-minute window
SET LOCAL ROLE service_role;
SELECT pg_temp.expect('the first request is allowed and counted as 1',
  (SELECT allowed AND retry_after_seconds = 0 AND request_count = 1 FROM public.take_api_rate_limit('test:a', 2, 60000)));
SELECT pg_temp.expect('the second is allowed',
  (SELECT allowed AND request_count = 2 FROM public.take_api_rate_limit('test:a', 2, 60000)));
SELECT pg_temp.expect('the third is refused, with a retry within the window',
  (SELECT NOT allowed AND retry_after_seconds BETWEEN 1 AND 60 AND request_count = 3 FROM public.take_api_rate_limit('test:a', 2, 60000)));
SELECT pg_temp.expect('another bucket has its own count',
  (SELECT allowed AND request_count = 1 FROM public.take_api_rate_limit('test:b', 2, 60000)));

-- An expired window starts over
UPDATE public.api_rate_limit_state SET window_reset_at = clock_timestamp() - interval '1 second' WHERE bucket_key = 'test:a';
SELECT pg_temp.expect('after the window ends, the count starts over at 1',
  (SELECT allowed AND request_count = 1 FROM public.take_api_rate_limit('test:a', 2, 60000)));
SELECT pg_temp.expect('and the new window ends about a minute from now',
  (SELECT window_reset_at BETWEEN clock_timestamp() + interval '55 seconds' AND clock_timestamp() + interval '61 seconds'
   FROM public.api_rate_limit_state WHERE bucket_key = 'test:a'));
RESET ROLE;

SELECT pg_temp.expect('RLS is on', (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.api_rate_limit_state'::regclass));
SELECT pg_temp.expect('no policy lets anyone in', NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'api_rate_limit_state'));

-- Signed-in users and anonymous visitors can't call the function or read or write the table
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['authenticated', 'anon'] LOOP
    EXECUTE format('SET LOCAL ROLE %I', r);
    BEGIN
      PERFORM public.take_api_rate_limit('test:c', 100, 60000);
      RAISE EXCEPTION 'FAIL: % could call take_api_rate_limit', r;
    EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok - % can''t call take_api_rate_limit', r;
    END;
    BEGIN
      PERFORM 1 FROM public.api_rate_limit_state;
      RAISE EXCEPTION 'FAIL: % could read api_rate_limit_state', r;
    EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok - % can''t read api_rate_limit_state', r;
    END;
    BEGIN
      INSERT INTO public.api_rate_limit_state VALUES ('test:d', 0, now());
      RAISE EXCEPTION 'FAIL: % could write api_rate_limit_state', r;
    EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok - % can''t write api_rate_limit_state', r;
    END;
    RESET ROLE;
  END LOOP;
END $$;

ROLLBACK;
