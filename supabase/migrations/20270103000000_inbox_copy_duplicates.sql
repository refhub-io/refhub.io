-- An inbox item's duplicate, and what a merge files it as, can be a vault copy with no library
-- record (forks and API imports make those), not only a library record. Before, the duplicate
-- check found such copies but couldn't store them (duplicate_of_publication_id references
-- publications), so merge did nothing. Each pair holds one paper at most.
ALTER TABLE public.inbox_items
  ADD COLUMN duplicate_of_vault_publication_id uuid REFERENCES public.vault_publications(id) ON DELETE SET NULL,
  ADD COLUMN filed_vault_publication_id uuid REFERENCES public.vault_publications(id) ON DELETE SET NULL,
  ADD CONSTRAINT inbox_items_one_duplicate CHECK (num_nonnulls(duplicate_of_publication_id, duplicate_of_vault_publication_id) <= 1),
  ADD CONSTRAINT inbox_items_filed_once CHECK (num_nonnulls(filed_publication_id, filed_vault_publication_id) <= 1);

-- ON DELETE SET NULL looks these up from vault_publications' side.
CREATE INDEX inbox_items_duplicate_copy_idx ON public.inbox_items (duplicate_of_vault_publication_id) WHERE duplicate_of_vault_publication_id IS NOT NULL;
CREATE INDEX inbox_items_filed_copy_idx ON public.inbox_items (filed_vault_publication_id) WHERE filed_vault_publication_id IS NOT NULL;
