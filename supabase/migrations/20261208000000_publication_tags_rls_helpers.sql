-- publication_tags' row-level security, made cheap without changing who may do what
-- (refhub-io/.netlify#49 follow-up).
--
-- The two policies checked each row with EXISTS subqueries over vault_publications, vaults,
-- vault_shares, publications and vault_papers. Those tables have row-level security of their own,
-- so every row's check set off theirs as well: over 2,300 subplans in one plan. Reading the tag links
-- of 150 papers took 73 ms instead of 1 ms, and deleting one paper's 12 links 61 ms. A vault with
-- 900 papers and 11,000 tag links pushed parallel tag writes past the 8 s statement timeout.
--
-- Each branch of each policy now calls a helper below. The helpers are SECURITY DEFINER, so they
-- read those tables directly, and their conditions are the policies' own, word for word: the same
-- owner, share, role, visibility and archive rules. test/sql/publication-tags-access.sql checks
-- the rules; the comparison in the PR checked, user by user and row by row, that the old and new
-- policies allow exactly the same reads, updates, deletes and inserts.

-- A canonical paper's link: readable when the paper is yours, or is in a vault you own, are
-- shared into, or that is public. (The old SELECT policy's first two branches.)
CREATE OR REPLACE FUNCTION public.publication_tag_canonical_readable(p_publication_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.publications AS p
    LEFT JOIN public.vault_papers AS vp ON p.id = vp.publication_id
    LEFT JOIN public.vaults AS v ON vp.vault_id = v.id
    LEFT JOIN public.vault_shares AS vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
    WHERE p.id = p_publication_id
      AND (p.user_id = (SELECT auth.uid())
           OR (v.id IS NOT NULL
               AND (v.user_id = (SELECT auth.uid())
                    OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL)
                    OR v.visibility = 'public'))));
$$;

-- A vault copy's link: readable when you own the vault, are shared into it, or it is public.
-- (The old SELECT policy's third branch.)
CREATE OR REPLACE FUNCTION public.publication_tag_vault_paper_readable(p_vault_publication_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.vault_publications AS vp
    LEFT JOIN public.vaults AS v ON vp.vault_id = v.id
    LEFT JOIN public.vault_shares AS vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
    WHERE vp.id = p_vault_publication_id
      AND (v.user_id = (SELECT auth.uid())
           OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL)
           OR v.visibility = 'public'));
$$;

-- A canonical paper's link: writable when the paper is yours, or is in an unarchived vault you own
-- or edit. (The old ALL policy's first two branches.)
CREATE OR REPLACE FUNCTION public.publication_tag_canonical_writable(p_publication_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.publications AS p
    LEFT JOIN public.vault_papers AS vp ON p.id = vp.publication_id
    LEFT JOIN public.vaults AS v ON vp.vault_id = v.id
    LEFT JOIN public.vault_shares AS vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
    WHERE p.id = p_publication_id
      AND (p.user_id = (SELECT auth.uid())
           OR (v.id IS NOT NULL
               AND v.archived_at IS NULL
               AND (v.user_id = (SELECT auth.uid())
                    OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL AND vs.role <> 'viewer')))));
$$;

-- A vault copy's link: writable when its vault is unarchived and you own or edit it. (The old ALL
-- policy's third branch.)
CREATE OR REPLACE FUNCTION public.publication_tag_vault_paper_writable(p_vault_publication_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.vault_publications AS vp
    LEFT JOIN public.vaults AS v ON vp.vault_id = v.id
    LEFT JOIN public.vault_shares AS vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
    WHERE vp.id = p_vault_publication_id
      AND v.archived_at IS NULL
      AND (v.user_id = (SELECT auth.uid())
           OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL AND vs.role <> 'viewer')));
$$;

-- Which tag a link may use: on a vault copy, the vault's own tags or your personal ones; on a
-- canonical paper, your own tags or those of an unarchived vault you own or edit. (The old ALL
-- policy's WITH CHECK tag rule.)
CREATE OR REPLACE FUNCTION public.publication_tag_tag_allowed(p_tag_id uuid, p_vault_publication_id uuid, p_publication_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (p_vault_publication_id IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.tags AS t
            JOIN public.vault_publications AS vp ON vp.id = p_vault_publication_id
            WHERE t.id = p_tag_id
              AND (t.vault_id = vp.vault_id OR (t.vault_id IS NULL AND t.user_id = (SELECT auth.uid())))))
      OR (p_vault_publication_id IS NULL AND p_publication_id IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.tags AS t
            WHERE t.id = p_tag_id
              AND (t.user_id = (SELECT auth.uid())
                   OR EXISTS (
                     SELECT 1
                     FROM public.vaults AS v
                     LEFT JOIN public.vault_shares AS vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
                     WHERE v.id = t.vault_id
                       AND v.archived_at IS NULL
                       AND (v.user_id = (SELECT auth.uid())
                            OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL AND vs.role <> 'viewer'))))));
$$;

-- Policies call these as the signed-in user (or a visitor, for reads), so both may execute them.
REVOKE ALL ON FUNCTION public.publication_tag_canonical_readable(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.publication_tag_vault_paper_readable(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.publication_tag_canonical_writable(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.publication_tag_vault_paper_writable(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.publication_tag_tag_allowed(uuid, uuid, uuid) FROM PUBLIC;
-- Supabase's default privileges grant new functions to anon directly; revoking from PUBLIC alone
-- leaves that. Signed-out visitors only read, so only the read helpers are theirs.
REVOKE ALL ON FUNCTION public.publication_tag_canonical_writable(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.publication_tag_vault_paper_writable(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.publication_tag_tag_allowed(uuid, uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.publication_tag_canonical_readable(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.publication_tag_vault_paper_readable(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.publication_tag_canonical_writable(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.publication_tag_vault_paper_writable(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.publication_tag_tag_allowed(uuid, uuid, uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Users can access publication tags for accessible publications" ON public.publication_tags;
CREATE POLICY "Users can access publication tags for accessible publications" ON public.publication_tags
  FOR SELECT TO authenticated, anon
  USING (
    (publication_id IS NOT NULL AND public.publication_tag_canonical_readable(publication_id))
    OR (vault_publication_id IS NOT NULL AND public.publication_tag_vault_paper_readable(vault_publication_id))
  );

DROP POLICY IF EXISTS "Users can manage publication tags for own publications and acce" ON public.publication_tags;
CREATE POLICY "Users can manage publication tags for own publications and acce" ON public.publication_tags
  TO authenticated
  USING (
    (publication_id IS NOT NULL AND public.publication_tag_canonical_writable(publication_id))
    OR (vault_publication_id IS NOT NULL AND public.publication_tag_vault_paper_writable(vault_publication_id))
  )
  WITH CHECK (
    ((publication_id IS NOT NULL AND public.publication_tag_canonical_writable(publication_id))
     OR (vault_publication_id IS NOT NULL AND public.publication_tag_vault_paper_writable(vault_publication_id)))
    AND public.publication_tag_tag_allowed(tag_id, vault_publication_id, publication_id)
  );
