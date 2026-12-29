-- Provider limits, done right (follow-up to #549's cascading expansion):
--
-- 1. take_semantic_scholar_slot(): Semantic Scholar's key allows about one request a second, for
--    everyone. take_semantic_scholar_rate_limit() counts calls in a fixed window (60 per 60 s), which
--    lets a burst through in the first second that Semantic Scholar then refuses. A slot spaces them:
--    each call books the next free slot, shared by every function instance, waits for it (when the
--    wait is short enough) and calls; a longer queue is answered at once with how long to wait.
-- 2. take_openalex_budget() and take_semantic_scholar_rate_limit(): the first call ever of a bucket
--    raced (two calls both found no row and both inserted: 23505 on the primary key, read as "budget
--    exhausted"). The row is now created with ON CONFLICT DO NOTHING before it's locked.
-- 3. All three, and their tables, are the service role's alone: anon and authenticated could call
--    them through /rpc, and so drain the shared OpenAlex budget, or the Semantic Scholar limiter,
--    without signing in. The API calls them with the service role only.

CREATE TABLE IF NOT EXISTS public.semantic_scholar_pacing_state (
  bucket_key text PRIMARY KEY,
  next_slot_at timestamptz NOT NULL
);
ALTER TABLE public.semantic_scholar_pacing_state ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.take_semantic_scholar_slot(p_bucket_key text, p_interval_ms integer, p_max_wait_ms integer)
RETURNS TABLE (allowed boolean, wait_ms integer)
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_slot timestamptz;
  v_wait integer;
BEGIN
  INSERT INTO semantic_scholar_pacing_state (bucket_key, next_slot_at) VALUES (p_bucket_key, v_now)
  ON CONFLICT (bucket_key) DO NOTHING;
  -- FOR UPDATE serializes the callers of one bucket: the only thing that coordinates Netlify's
  -- independent function instances.
  SELECT greatest(next_slot_at, v_now) INTO v_slot
  FROM semantic_scholar_pacing_state WHERE bucket_key = p_bucket_key FOR UPDATE;
  v_wait := ceil(extract(epoch FROM (v_slot - v_now)) * 1000)::integer;
  IF v_wait > p_max_wait_ms THEN
    RETURN QUERY SELECT false, v_wait;
    RETURN;
  END IF;
  UPDATE semantic_scholar_pacing_state
  SET next_slot_at = v_slot + make_interval(secs => p_interval_ms / 1000.0)
  WHERE bucket_key = p_bucket_key;
  RETURN QUERY SELECT true, v_wait;
END;
$$;

CREATE OR REPLACE FUNCTION public.take_openalex_budget(p_bucket_key text, p_cost_usd numeric, p_daily_budget_usd numeric)
RETURNS TABLE (allowed boolean, spent_usd numeric)
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_next_reset timestamptz := date_trunc('day', v_now) + interval '1 day';
  v_reset_at timestamptz;
  v_spent numeric;
BEGIN
  INSERT INTO openalex_budget_state (bucket_key, spent_usd, window_reset_at) VALUES (p_bucket_key, 0, v_next_reset)
  ON CONFLICT (bucket_key) DO NOTHING;
  SELECT obs.window_reset_at, obs.spent_usd INTO v_reset_at, v_spent
  FROM openalex_budget_state AS obs WHERE obs.bucket_key = p_bucket_key FOR UPDATE;

  IF v_reset_at <= v_now THEN
    v_spent := 0;
    v_reset_at := v_next_reset;
  END IF;

  IF v_spent + p_cost_usd > p_daily_budget_usd THEN
    UPDATE openalex_budget_state SET spent_usd = v_spent, window_reset_at = v_reset_at WHERE bucket_key = p_bucket_key;
    RETURN QUERY SELECT false, v_spent;
    RETURN;
  END IF;

  UPDATE openalex_budget_state SET spent_usd = v_spent + p_cost_usd, window_reset_at = v_reset_at WHERE bucket_key = p_bucket_key;
  RETURN QUERY SELECT true, v_spent + p_cost_usd;
END;
$$;

CREATE OR REPLACE FUNCTION public.take_semantic_scholar_rate_limit(p_bucket_key text, p_max_requests integer, p_window_ms integer)
RETURNS TABLE (allowed boolean, retry_after_seconds integer)
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_reset_at timestamptz;
  v_count integer;
BEGIN
  INSERT INTO semantic_scholar_rate_limit_state (bucket_key, request_count, window_reset_at)
  VALUES (p_bucket_key, 0, v_now + make_interval(secs => p_window_ms / 1000.0))
  ON CONFLICT (bucket_key) DO NOTHING;
  SELECT window_reset_at, request_count INTO v_reset_at, v_count
  FROM semantic_scholar_rate_limit_state WHERE bucket_key = p_bucket_key FOR UPDATE;

  IF v_reset_at <= v_now THEN
    UPDATE semantic_scholar_rate_limit_state
    SET request_count = 1, window_reset_at = v_now + make_interval(secs => p_window_ms / 1000.0)
    WHERE bucket_key = p_bucket_key;
    RETURN QUERY SELECT true, 0;
    RETURN;
  END IF;

  IF v_count >= p_max_requests THEN
    RETURN QUERY SELECT false, GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_reset_at - v_now)))::integer);
    RETURN;
  END IF;

  UPDATE semantic_scholar_rate_limit_state SET request_count = request_count + 1 WHERE bucket_key = p_bucket_key;
  RETURN QUERY SELECT true, 0;
END;
$$;

-- The service role's alone.
REVOKE ALL ON TABLE public.semantic_scholar_pacing_state, public.openalex_budget_state, public.semantic_scholar_rate_limit_state FROM anon, authenticated;
GRANT ALL ON TABLE public.semantic_scholar_pacing_state, public.openalex_budget_state, public.semantic_scholar_rate_limit_state TO service_role;
REVOKE ALL ON FUNCTION public.take_semantic_scholar_slot(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.take_openalex_budget(text, numeric, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.take_semantic_scholar_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.take_semantic_scholar_slot(text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.take_openalex_budget(text, numeric, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.take_semantic_scholar_rate_limit(text, integer, integer) TO service_role;
