-- Chat apps (claude.ai, ChatGPT) connect to refhub's MCP server through Supabase's OAuth 2.1 server
-- (refhub-io/.netlify#102). When the user approves an app on refhub's consent page, refhub makes an
-- API key for it with the scopes and vaults they chose; the app never sees the key. It holds its
-- Supabase access token, whose client_id claim the API matches to this column to find the key, so
-- scopes, vault limits, expiry, revocation and the audit work as for any key.
ALTER TABLE public.api_keys ADD COLUMN IF NOT EXISTS oauth_client_id text;

COMMENT ON COLUMN public.api_keys.oauth_client_id IS
  'The OAuth client (chat app) this key was made for on the consent page; null for an ordinary key.';

-- One active key per user per app: approving an app again replaces its key (the API revokes the old one).
CREATE UNIQUE INDEX IF NOT EXISTS api_keys_one_active_per_app
  ON public.api_keys (owner_user_id, oauth_client_id)
  WHERE oauth_client_id IS NOT NULL AND revoked_at IS NULL;
