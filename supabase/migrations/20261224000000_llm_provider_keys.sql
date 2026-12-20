-- bibbi's LLM keys (refhub-io/.netlify#103): users bring their own key for an OpenAI-style chat
-- API, and the API stores it in user_provider_keys exactly like a Semantic Scholar/OpenAlex key
-- (AES-256-GCM-encrypted, service role only, a 4-character hint for the browser).
--
-- Only the provider list changes: openai, mistral, deepseek and gemini join semantic_scholar and
-- openalex. Anthropic comes later, with its own connector (#103 phase 2). Deploy this before the
-- API version that accepts these providers (3.2.0), or saving one of them fails the CHECK.
ALTER TABLE public.user_provider_keys
  DROP CONSTRAINT IF EXISTS user_provider_keys_provider_check,
  ADD CONSTRAINT user_provider_keys_provider_check
    CHECK (provider IN ('semantic_scholar', 'openalex', 'openai', 'mistral', 'deepseek', 'gemini'));
