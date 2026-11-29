-- Three database permission rules made exact. Each closes a gap for future callers and direct
-- database use; the app's own calls already keep to them.
--
-- 1. user_can_access_vault(): a public vault satisfies only 'viewer'. It also said yes to 'editor'
--    and 'owner'; every caller asks for 'viewer' today.
-- 2. publication_tags: a new or changed tag link must use a tag that fits the paper. A vault's copy
--    takes that vault's tags or the writer's own personal tags, as create_vault_publication()
--    already checks. A canonical paper takes the writer's own tags or a tag of a vault they can
--    edit. Existing links stay as they are and can still be removed.
-- 3. vault_forks: one insert policy instead of two overlapping ones. The broader one let you record
--    a fork of your own public vault, which the one kept forbids, as the app does.

CREATE OR REPLACE FUNCTION public.user_can_access_vault(p_vault_uuid uuid, p_required_permission text DEFAULT 'viewer')
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  vault_owner_id UUID;
  user_share_permission TEXT;
BEGIN
  -- Check if user is vault owner (most direct check)
  SELECT user_id INTO vault_owner_id FROM vaults WHERE id = p_vault_uuid;
  IF vault_owner_id = auth.uid() THEN RETURN TRUE; END IF;

  -- Check share permissions
  SELECT role INTO user_share_permission
  FROM vault_shares
  WHERE vault_id = p_vault_uuid
  AND (shared_with_user_id = auth.uid()
       OR (shared_with_email = (SELECT email FROM auth.users WHERE id = auth.uid()) AND shared_with_user_id IS NULL));

  -- Check if user has required permission level
  IF p_required_permission = 'viewer' AND user_share_permission IN ('viewer', 'editor', 'owner') THEN RETURN TRUE; END IF;
  IF p_required_permission = 'editor' AND user_share_permission IN ('editor', 'owner') THEN RETURN TRUE; END IF;
  IF p_required_permission = 'owner' AND user_share_permission = 'owner' THEN RETURN TRUE; END IF;

  -- A public vault can be viewed by anyone; it grants nothing more.
  IF p_required_permission = 'viewer'
     AND EXISTS (SELECT 1 FROM vaults WHERE id = p_vault_uuid AND visibility = 'public') THEN RETURN TRUE; END IF;

  RETURN FALSE;
END;
$$;

ALTER POLICY "Users can manage publication tags for own publications and acce" ON public.publication_tags
  WITH CHECK (
    -- Who may write the link: unchanged from 20261129120000.
    (
      (
        publication_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM public.publications p
          WHERE p.id = publication_tags.publication_id
            AND p.user_id = (SELECT auth.uid())
        )
      )
      OR (
        publication_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM public.publications p
          LEFT JOIN public.vault_papers vp ON p.id = vp.publication_id
          LEFT JOIN public.vaults v ON vp.vault_id = v.id
          LEFT JOIN public.vault_shares vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
          WHERE p.id = publication_tags.publication_id
            AND (
              p.user_id = (SELECT auth.uid())
              OR (
                v.id IS NOT NULL
                AND v.archived_at IS NULL
                AND (
                  v.user_id = (SELECT auth.uid())
                  OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL AND vs.role <> 'viewer'::public.vault_permission)
                )
              )
            )
        )
      )
      OR (
        vault_publication_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM public.vault_publications vp
          LEFT JOIN public.vaults v ON vp.vault_id = v.id
          LEFT JOIN public.vault_shares vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
          WHERE vp.id = publication_tags.vault_publication_id
            AND v.archived_at IS NULL
            AND (
              v.user_id = (SELECT auth.uid())
              OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL AND vs.role <> 'viewer'::public.vault_permission)
            )
        )
      )
    )
    -- Which tag it may use.
    AND (
      (
        vault_publication_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM public.tags t
          JOIN public.vault_publications vp ON vp.id = publication_tags.vault_publication_id
          WHERE t.id = publication_tags.tag_id
            AND (t.vault_id = vp.vault_id OR (t.vault_id IS NULL AND t.user_id = (SELECT auth.uid())))
        )
      )
      OR (
        vault_publication_id IS NULL
        AND publication_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM public.tags t
          WHERE t.id = publication_tags.tag_id
            AND (
              t.user_id = (SELECT auth.uid())
              OR EXISTS (
                SELECT 1
                FROM public.vaults v
                LEFT JOIN public.vault_shares vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
                WHERE v.id = t.vault_id
                  AND v.archived_at IS NULL
                  AND (
                    v.user_id = (SELECT auth.uid())
                    OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL AND vs.role <> 'viewer'::public.vault_permission)
                  )
              )
            )
        )
      )
    )
  );

-- "Users can fork public vaults" stays: the original must be public and not yours, and the fork
-- must be a vault of yours.
DROP POLICY IF EXISTS "Authenticated users can fork public vaults" ON public.vault_forks;
