-- Chat apps' OAuth tokens work only through refhub's API (refhub-io/.netlify#102).
--
-- A Supabase OAuth access token is the user's JWT plus the app's client_id: as it comes, it would
-- let the app (claude.ai, ChatGPT…) call PostgREST, Storage or Realtime directly as the user and skip
-- the scopes and vaults the user chose on refhub's consent page. So:
--   1. The custom access token hook gives an app's token the role oauth_app, which can do nothing:
--      PostgREST, Storage and Realtime all act as the token's role. Web sign-ins are untouched.
--      (Turn it on in the dashboard: Authentication → Hooks → Customize Access Token →
--      public.custom_access_token_hook.)
--   2. PostgREST's pre-request check refuses any request whose token has a client_id, whatever its
--      role: database functions granted to PUBLIC would otherwise still run.
--   3. Storage refuses app tokens with its own rule, for the case where the hook is off. (Realtime
--      relies on the hook's role; refhub's API also accepts an app's token only with that role, so a
--      hook left off shows at once: connected apps don't work.)
-- refhub's API verifies an app's token itself (signature, issuer, audience, client_id) and acts with
-- its own credentials, so neither layer touches it.

-- 1. The role an app's token gets: no privileges anywhere.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oauth_app') THEN
    CREATE ROLE oauth_app NOLOGIN NOINHERIT;
  END IF;
END $$;
COMMENT ON ROLE oauth_app IS 'A chat app''s OAuth token: no direct access; it works only through refhub''s API.';
-- PostgREST may switch to it, so a request with such a token is refused cleanly rather than failing oddly.
GRANT oauth_app TO authenticator;

CREATE OR REPLACE FUNCTION public.custom_access_token_hook(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
BEGIN
  IF coalesce(event -> 'claims' ->> 'client_id', '') <> '' THEN
    RETURN jsonb_set(event, '{claims,role}', '"oauth_app"');
  END IF;
  RETURN event;
END;
$$;
REVOKE ALL ON FUNCTION public.custom_access_token_hook(jsonb) FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.custom_access_token_hook(jsonb) TO supabase_auth_admin;

-- 2. PostgREST's pre-request check.
CREATE OR REPLACE FUNCTION public.reject_oauth_app_requests()
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
BEGIN
  IF coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'client_id', '') <> '' OR current_user = 'oauth_app' THEN
    RAISE EXCEPTION 'app_token_not_allowed: a connected app''s token works only through refhub''s API'
      USING ERRCODE = '42501';
  END IF;
END;
$$;
-- Every role PostgREST acts as runs it before each request.
GRANT EXECUTE ON FUNCTION public.reject_oauth_app_requests() TO anon, authenticated, service_role, oauth_app;

ALTER ROLE authenticator SET pgrst.db_pre_request = 'public.reject_oauth_app_requests';
NOTIFY pgrst, 'reload config';

-- 3. Storage doesn't run PostgREST's check: its own rule refuses an app token, for the case where
--    the hook isn't turned on (with the hook, the role oauth_app has no access to storage anyway).
DROP POLICY IF EXISTS "connected apps only through refhub's API" ON storage.objects;
CREATE POLICY "connected apps only through refhub's API" ON storage.objects
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (coalesce(auth.jwt() ->> 'client_id', '') = '')
  WITH CHECK (coalesce(auth.jwt() ->> 'client_id', '') = '');

-- 4. Realtime applies each table's own rules (and realtime.messages' for broadcast channels): every
--    table with live updates refuses an app token too, for the case where the hook is off. The check
--    is a constant per query ((SELECT ...)), not per row. test/sql/oauth-app-tokens-blocked.sql fails
--    if a table is added to the publication without it.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT schemaname, tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', 'connected apps only through refhub''s API', t.schemaname, t.tablename);
    EXECUTE format('CREATE POLICY %I ON %I.%I AS RESTRICTIVE FOR SELECT TO authenticated USING ((SELECT coalesce(auth.jwt() ->> %L, %L)) = %L)',
      'connected apps only through refhub''s API', t.schemaname, t.tablename, 'client_id', '', '');
  END LOOP;
END $$;
DROP POLICY IF EXISTS "connected apps only through refhub's API" ON realtime.messages;
CREATE POLICY "connected apps only through refhub's API" ON realtime.messages
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT coalesce(auth.jwt() ->> 'client_id', '')) = '');
