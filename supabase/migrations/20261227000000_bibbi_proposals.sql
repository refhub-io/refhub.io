-- bibbi's proposals (refhub-io/refhub.io#447): changes bibbi suggests in a chat (tags, a relation, a
-- paper for the inbox, a research note, a paper's star or reading status). Nothing changes until the
-- user approves one; the API then runs the matching write route as the user, with access checked
-- again, and records the outcome here. Like the other bibbi tables, it's the API's alone: RLS on, no
-- policies, no grants to anon or authenticated. Proposals go with their conversation, so the daily
-- 7-day cleanup removes them too.
CREATE TABLE public.bibbi_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.bibbi_conversations (id) ON DELETE CASCADE,
  tool_call_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('tags', 'relation', 'inbox', 'note', 'paper_state')),
  vault_id uuid REFERENCES public.vaults (id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  summary text NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 300),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'failed')),
  result jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  -- the inbox is the user's own; every other kind changes a vault
  CONSTRAINT bibbi_proposals_vault_by_kind CHECK ((kind = 'inbox') = (vault_id IS NULL)),
  CONSTRAINT bibbi_proposals_one_per_call UNIQUE (conversation_id, tool_call_id)
);

CREATE INDEX bibbi_proposals_conversation_idx ON public.bibbi_proposals (conversation_id, created_at);

ALTER TABLE public.bibbi_proposals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bibbi_proposals FROM anon, authenticated;

COMMENT ON TABLE public.bibbi_proposals IS
  'Changes bibbi proposed in a chat; run only when the user approves them through the API. Service role only.';
