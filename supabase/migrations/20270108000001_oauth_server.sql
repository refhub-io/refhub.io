-- refhub's own OAuth server for chat apps (refhub-io/.netlify#102): claude.ai and ChatGPT sign in to
-- refhub's MCP server here, not through Supabase's OAuth server, so they never hold a Supabase token.
-- The access token they get is an API key made on approval (api_keys.oauth_client_id), which works
-- only with refhub's API. Both tables are the API's alone: RLS on, no policies, so only the service
-- role reads them.

-- Apps that registered themselves (dynamic client registration). Public clients: no secret, PKCE.
CREATE TABLE IF NOT EXISTS public.oauth_clients (
  client_id text PRIMARY KEY,
  client_name text NOT NULL CHECK (length(btrim(client_name)) BETWEEN 1 AND 200),
  redirect_uris text[] NOT NULL CHECK (cardinality(redirect_uris) BETWEEN 1 AND 10),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.oauth_clients IS 'Chat apps that registered with refhub''s OAuth server; redirect addresses must match exactly.';

-- Sign-ins in progress: pending until the user approves or denies on refhub.io/oauth/consent; an
-- approval stores the chosen scopes and vaults and the hash of a one-time code, which the app swaps
-- (with its PKCE verifier) for the access token at most once.
CREATE TABLE IF NOT EXISTS public.oauth_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id text NOT NULL REFERENCES public.oauth_clients (client_id) ON DELETE CASCADE,
  redirect_uri text NOT NULL,
  state text,
  code_challenge text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied', 'exchanged')),
  user_id uuid REFERENCES auth.users (id) ON DELETE CASCADE,
  scopes text[],
  vault_ids uuid[],
  code_hash text UNIQUE,
  api_key_id uuid REFERENCES public.api_keys (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '10 minutes'
);
COMMENT ON TABLE public.oauth_requests IS 'Sign-ins to refhub''s OAuth server in progress; a code is stored only as a hash and used once.';
CREATE INDEX IF NOT EXISTS oauth_requests_client_id_idx ON public.oauth_requests (client_id);
CREATE INDEX IF NOT EXISTS oauth_requests_expires_at_idx ON public.oauth_requests (expires_at);

ALTER TABLE public.oauth_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oauth_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.oauth_clients, public.oauth_requests FROM anon, authenticated;
