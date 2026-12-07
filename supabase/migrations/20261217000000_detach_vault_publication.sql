-- Detach a synced paper into a copy of your own (#298).
--
-- A copy follows the paper it was copied from through original_publication_id: an edit by that
-- paper's owner, or by a collaborator who can edit one of the owner's vaults holding it, reaches
-- every copy of it (paper_edit_syncs and rollup_paper_patch, 20261129000000_atomic_paper_writes.sql).
-- Detaching gives the copy a library record of its own, so nothing syncs in either direction
-- afterwards: later edits to the shared paper reach its other copies, not this one, and edits to
-- this one reach only its new record.
--
-- Its tags, notes, relations and sections are on the copy and stay. A stored PDF you kept on the
-- shared paper's record (yours: stored PDFs are per user) is copied onto the copy, which no longer
-- reads that record's.

ALTER TABLE public.vault_publications ADD COLUMN IF NOT EXISTS detached_at timestamptz;
COMMENT ON COLUMN public.vault_publications.detached_at IS
  'When this copy was detached from the shared paper it followed (detach_vault_publication); null if never.';

-- Whether a copy follows someone else's paper, and whose: { synced, owner: { display_name,
-- username } }. Only for a copy in a vault the caller owns that isn't a fork: that's where
-- detaching is offered.
CREATE OR REPLACE FUNCTION public.vault_publication_sync_source(p_vault_publication_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE((
    SELECT jsonb_build_object(
      'synced', true,
      'owner', jsonb_build_object('display_name', pr.display_name, 'username', pr.username))
    FROM public.vault_publications AS vp
    JOIN public.vaults AS v ON v.id = vp.vault_id
    JOIN public.publications AS p ON p.id = vp.original_publication_id
    LEFT JOIN public.profiles AS pr ON pr.user_id = p.user_id
    WHERE vp.id = p_vault_publication_id
      AND v.user_id = (SELECT auth.uid())
      AND p.user_id <> (SELECT auth.uid())
      AND NOT EXISTS (SELECT 1 FROM public.vault_forks AS f WHERE f.forked_vault_id = v.id)),
    jsonb_build_object('synced', false, 'owner', NULL));
$$;

-- Detach a synced copy in your own vault into a paper of your own, in one transaction. Returns the
-- copy as saved.
CREATE OR REPLACE FUNCTION public.detach_vault_publication(p_vault_publication_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  copy public.vault_publications;
  new_id uuid;
  result jsonb;
BEGIN
  SELECT vp.* INTO copy FROM public.vault_publications AS vp WHERE vp.id = p_vault_publication_id;
  -- One answer for a paper that doesn't exist, one the caller can't detach, and one that isn't synced.
  IF me IS NULL OR copy.id IS NULL
     OR NOT (public.vault_publication_sync_source(p_vault_publication_id)->>'synced')::boolean
     OR EXISTS (SELECT 1 FROM public.vaults AS v WHERE v.id = copy.vault_id AND v.archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'this paper can''t be detached' USING ERRCODE = '42501';
  END IF;

  -- Its own library record, with the copy's bibliographic fields as they are now.
  INSERT INTO public.publications (
    user_id, title, authors, year, journal, volume, issue, pages, doi, url, abstract, pdf_url, bibtex_key,
    publication_type, booktitle, chapter, edition, editor, howpublished, institution, number, organization,
    publisher, school, series, type, eid, isbn, issn, keywords)
  VALUES (
    me, copy.title, COALESCE(copy.authors, '{}'), copy.year, copy.journal, copy.volume, copy.issue, copy.pages,
    copy.doi, copy.url, copy.abstract, copy.pdf_url, copy.bibtex_key, copy.publication_type, copy.booktitle,
    copy.chapter, copy.edition, copy.editor, copy.howpublished, copy.institution, copy.number,
    copy.organization, copy.publisher, copy.school, copy.series, copy.type, copy.eid, copy.isbn, copy.issn,
    copy.keywords)
  RETURNING id INTO new_id;

  -- A PDF you stored on the shared paper's record, onto the copy, unless it has its own.
  INSERT INTO public.publication_pdf_assets (user_id, vault_publication_id, storage_provider, source_pdf_url, stored_pdf_url, stored_file_id, status, error_message)
  SELECT me, copy.id, a.storage_provider, a.source_pdf_url, a.stored_pdf_url, a.stored_file_id, a.status, a.error_message
  FROM public.publication_pdf_assets AS a
  WHERE a.user_id = me AND a.publication_id = copy.original_publication_id AND a.vault_publication_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.publication_pdf_assets AS b
                    WHERE b.vault_publication_id = copy.id AND b.storage_provider = a.storage_provider);

  UPDATE public.vault_publications SET original_publication_id = new_id, detached_at = now()
  WHERE id = copy.id;

  SELECT to_jsonb(vp) INTO result FROM public.vault_publications AS vp WHERE vp.id = copy.id;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.vault_publication_sync_source(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.detach_vault_publication(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vault_publication_sync_source(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.detach_vault_publication(uuid) TO authenticated;
