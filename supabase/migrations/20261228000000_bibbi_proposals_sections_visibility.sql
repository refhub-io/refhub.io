-- bibbi can propose curated sections and a vault's visibility (refhub-io/refhub.io#447). Both are
-- owner-only changes, checked by the API when it plans and again when the user approves; here only
-- the list of kinds grows. Each needs a vault, which bibbi_proposals_vault_by_kind already requires.
ALTER TABLE public.bibbi_proposals DROP CONSTRAINT bibbi_proposals_kind_check;
ALTER TABLE public.bibbi_proposals ADD CONSTRAINT bibbi_proposals_kind_check
  CHECK (kind IN ('tags', 'relation', 'inbox', 'note', 'paper_state', 'sections', 'visibility'));
