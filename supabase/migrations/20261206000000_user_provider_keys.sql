-- Users' own Semantic Scholar and OpenAlex API keys (refhub-io/.netlify#31). The API uses a
-- user's key for their discovery requests instead of refhub's shared one, and falls back to the
-- shared path when it fails.
--
-- Only the API's service role touches this table: RLS is on with no policies, and anon and
-- authenticated have no grants, so not even a user's own encrypted key is readable from the browser.
-- The API encrypts keys (AES-256-GCM, PROVIDER_KEY_SECRET) before they reach the database, and
-- returns only key_hint (the last four characters) and the status.
CREATE TABLE IF NOT EXISTS public.user_provider_keys (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('semantic_scholar', 'openalex')),
  encrypted_key text NOT NULL,
  key_hint text NOT NULL CHECK (char_length(key_hint) <= 8),
  -- 'failing' once the provider has rejected the key (401/403) or it hit its own limit (429);
  -- set back to 'ok' by the next request that succeeds with it, or by saving a key again.
  status text NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'failing')),
  last_error text,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);

ALTER TABLE public.user_provider_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_provider_keys FROM anon, authenticated;

DROP TRIGGER IF EXISTS user_provider_keys_updated_at ON public.user_provider_keys;
CREATE TRIGGER user_provider_keys_updated_at
  BEFORE UPDATE ON public.user_provider_keys
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
