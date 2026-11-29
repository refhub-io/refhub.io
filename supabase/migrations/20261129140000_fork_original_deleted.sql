-- A vault can be deleted after it's been forked (#303). vault_forks.original_vault_id was NOT NULL,
-- but its foreign key is ON DELETE SET NULL, so deleting a forked vault failed on the constraint.
-- Now the fork record stays, without its original: the fork keeps its history, and its page says
-- the vault it came from was deleted.
ALTER TABLE public.vault_forks ALTER COLUMN original_vault_id DROP NOT NULL;
