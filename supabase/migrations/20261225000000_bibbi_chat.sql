-- bibbi's chat (refhub-io/refhub.io#447): bibbi is refhub's research assistant, run on the user's
-- own LLM key. These tables hold each user's model settings, conversations and messages.
--
-- Like user_provider_keys, they're the API's alone: RLS is on with no policies, and anon and
-- authenticated have no grants, so the browser goes through the API for everything. Messages can
-- hold paper metadata and the model's reasoning; nothing else needs to read them.
--
-- Conversations are kept for 7 days after their last message. The API hides older ones at once
-- and a daily scheduled function deletes them; last_message_at is indexed for that.

-- One custom OpenAI-compatible endpoint per user, beside the presets: its base URL, always https
-- (the API also keeps it to public addresses and never follows redirects), and an optional key
-- (some gateways need none). Presets still always have a key and never a URL.
ALTER TABLE public.user_provider_keys
  ADD COLUMN IF NOT EXISTS base_url text,
  ALTER COLUMN encrypted_key DROP NOT NULL,
  ALTER COLUMN key_hint DROP NOT NULL,
  DROP CONSTRAINT IF EXISTS user_provider_keys_provider_check,
  ADD CONSTRAINT user_provider_keys_provider_check
    CHECK (provider IN ('semantic_scholar', 'openalex', 'openai', 'mistral', 'deepseek', 'gemini', 'custom')),
  ADD CONSTRAINT user_provider_keys_base_url_check
    CHECK ((provider = 'custom') = (base_url IS NOT NULL) AND (base_url IS NULL OR (base_url ~ '^https://' AND char_length(base_url) <= 300))),
  ADD CONSTRAINT user_provider_keys_key_check
    CHECK (provider = 'custom' OR (encrypted_key IS NOT NULL AND key_hint IS NOT NULL));

CREATE TABLE IF NOT EXISTS public.bibbi_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  -- The LLM presets of user_provider_keys, or the user's custom endpoint; anthropic comes later
  -- (refhub-io/.netlify#103).
  provider text NOT NULL CHECK (provider IN ('openai', 'mistral', 'deepseek', 'gemini', 'custom')),
  model text NOT NULL CHECK (char_length(model) BETWEEN 1 AND 100),
  -- NULL is "model default": the request leaves reasoning_effort out. Which values a provider
  -- accepts is the API's check; this is the union.
  reasoning_effort text CHECK (reasoning_effort IN ('none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bibbi_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  -- The vault the chat is about, if any; the chat outlives the vault.
  vault_id uuid REFERENCES public.vaults(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bibbi_conversations_user_recent_idx ON public.bibbi_conversations (user_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS bibbi_conversations_last_message_idx ON public.bibbi_conversations (last_message_at);

CREATE TABLE IF NOT EXISTS public.bibbi_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.bibbi_conversations(id) ON DELETE CASCADE,
  seq integer NOT NULL,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'tool')),
  content text NOT NULL DEFAULT '',
  -- The model's thinking, when its provider shares it. DeepSeek needs it sent back on tool turns.
  reasoning text,
  -- An assistant message's tool calls: [{ id, name, arguments }].
  tool_calls jsonb,
  tool_call_id text,
  tool_name text,
  usage jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, seq),
  CONSTRAINT bibbi_messages_tool_call_id_check CHECK ((role = 'tool') = (tool_call_id IS NOT NULL))
);

-- A tool call has at most one result: a double click or a retry can't store two, which would
-- leave the conversation unusable (the provider refuses two results for one call).
CREATE UNIQUE INDEX IF NOT EXISTS bibbi_messages_one_result_per_call_idx
  ON public.bibbi_messages (conversation_id, tool_call_id) WHERE tool_call_id IS NOT NULL;

ALTER TABLE public.bibbi_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bibbi_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bibbi_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bibbi_settings FROM anon, authenticated;
REVOKE ALL ON public.bibbi_conversations FROM anon, authenticated;
REVOKE ALL ON public.bibbi_messages FROM anon, authenticated;

DROP TRIGGER IF EXISTS bibbi_settings_updated_at ON public.bibbi_settings;
CREATE TRIGGER bibbi_settings_updated_at
  BEFORE UPDATE ON public.bibbi_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
