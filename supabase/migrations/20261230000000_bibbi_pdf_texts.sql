-- bibbi reads PDFs (refhub-io/refhub.io#447, slice 3). When bibbi first opens a paper's PDF, the API
-- extracts its text per page and splits it into sections; this keeps the result so the next
-- question about the paper doesn't download and parse the PDF again.
--
-- One row per user, paper and source: the user's own Google Drive copy ('drive:<fileId>') or the
-- paper's PDF link ('url:<hash>'). source_version is the Drive file's modified time (or the link),
-- so a replaced file is extracted again. Rows are the API's alone, like the other bibbi tables: no
-- user reads or writes them directly. They're deleted after 7 days by the bibbi-cleanup job, and
-- with the paper or the account.

CREATE TABLE IF NOT EXISTS public.bibbi_pdf_texts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vault_publication_id uuid NOT NULL REFERENCES public.vault_publications(id) ON DELETE CASCADE,
  source text NOT NULL,
  source_version text,
  page_count integer NOT NULL CHECK (page_count >= 0),
  text_layer boolean NOT NULL,
  pages jsonb NOT NULL,
  sections jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bibbi_pdf_texts_user_item_source_key UNIQUE (user_id, vault_publication_id, source)
);

CREATE INDEX IF NOT EXISTS bibbi_pdf_texts_created_at_idx ON public.bibbi_pdf_texts (created_at);
CREATE INDEX IF NOT EXISTS bibbi_pdf_texts_vault_publication_id_idx ON public.bibbi_pdf_texts (vault_publication_id);

ALTER TABLE public.bibbi_pdf_texts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bibbi_pdf_texts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.bibbi_pdf_texts TO service_role;
