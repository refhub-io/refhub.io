-- Per-key and per-user rate limits on the API (refhub-io/.netlify#70). The API's function runs as
-- many independent instances, so the counters live here, like take_semantic_scholar_rate_limit's.
-- One row per bucket: "key:<api key id>:<cost class>" or "user:<user id>:<cost class>".
CREATE TABLE IF NOT EXISTS public.api_rate_limit_state (
  bucket_key text PRIMARY KEY,
  request_count integer NOT NULL,
  window_reset_at timestamptz NOT NULL
);

-- The API's alone: RLS on, no policy, no privileges for signed-in or anonymous users.
ALTER TABLE public.api_rate_limit_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.api_rate_limit_state FROM PUBLIC, anon, authenticated;

-- Counts one request in the bucket's fixed window and says whether it's within the limit. One
-- statement, so concurrent first requests for a new bucket can't collide on its insert (the
-- read-then-insert in take_semantic_scholar_rate_limit can, which is fine for its single global
-- bucket but not for one per key). Refused requests count too: a caller that keeps retrying
-- stays refused until the window ends.
CREATE OR REPLACE FUNCTION public.take_api_rate_limit(p_bucket_key text, p_max_requests integer, p_window_ms integer)
RETURNS TABLE (allowed boolean, retry_after_seconds integer, request_count integer)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_window interval := make_interval(secs => p_window_ms / 1000.0);
  v_count integer;
  v_reset_at timestamptz;
BEGIN
  INSERT INTO public.api_rate_limit_state AS s (bucket_key, request_count, window_reset_at)
  VALUES (p_bucket_key, 1, v_now + v_window)
  ON CONFLICT (bucket_key) DO UPDATE SET
    request_count = CASE WHEN s.window_reset_at <= v_now THEN 1 ELSE s.request_count + 1 END,
    window_reset_at = CASE WHEN s.window_reset_at <= v_now THEN v_now + v_window ELSE s.window_reset_at END
  RETURNING s.request_count, s.window_reset_at INTO v_count, v_reset_at;

  RETURN QUERY SELECT
    v_count <= p_max_requests,
    CASE WHEN v_count <= p_max_requests THEN 0
         ELSE GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_reset_at - v_now))))::integer END,
    v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.take_api_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.take_api_rate_limit(text, integer, integer) TO service_role;
