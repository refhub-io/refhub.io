-- vault_publications.authors defaults to an empty list, as publications.authors does. A vault copy
-- created without authors gets '{}' instead of NULL, and copies that are NULL now get '{}'. A patch
-- that sets authors to null explicitly still stores NULL, so the column stays nullable.
--
-- The backfill keeps each copy's updated_by: the set_vault_publication_updated_by trigger would
-- replace it with the migration's user, which is nobody. Re-running is safe: the default is set
-- again and the update finds nothing.

ALTER TABLE public.vault_publications ALTER COLUMN authors SET DEFAULT '{}'::text[];

ALTER TABLE public.vault_publications DISABLE TRIGGER vault_publications_set_updated_by;
UPDATE public.vault_publications SET authors = '{}'::text[] WHERE authors IS NULL;
ALTER TABLE public.vault_publications ENABLE TRIGGER vault_publications_set_updated_by;
