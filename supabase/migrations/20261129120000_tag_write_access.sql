-- Writing tags and tag links needs the same access as writing papers: the vault's owner or an
-- editor. A vault's public visibility only grants reading, as 20261125000005 made it for papers
-- (#242); these two write policies still had it. The read policies on both tables are unchanged,
-- so a public vault's tags and tag links stay visible to everyone who can see the vault.
--
-- A tag without a vault belongs to its creator. A vault's tags are written by the vault's owner
-- and editors, whoever created them. Otherwise each policy is restated as it was.

ALTER POLICY "Users can manage own tags and tags in editable vaults" ON public.tags
  USING (
    ((SELECT auth.uid()) = user_id AND vault_id IS NULL)
    OR (
      vault_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.vaults v
        LEFT JOIN public.vault_shares vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
        WHERE v.id = tags.vault_id
          AND v.archived_at IS NULL
          AND (
            v.user_id = (SELECT auth.uid())
            OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL AND vs.role <> 'viewer'::public.vault_permission)
          )
      )
    )
  )
  WITH CHECK (
    ((SELECT auth.uid()) = user_id AND vault_id IS NULL)
    OR (
      vault_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.vaults v
        LEFT JOIN public.vault_shares vs ON v.id = vs.vault_id AND vs.shared_with_user_id = (SELECT auth.uid())
        WHERE v.id = tags.vault_id
          AND v.archived_at IS NULL
          AND (
            v.user_id = (SELECT auth.uid())
            OR (vs.shared_with_user_id IS NOT NULL AND vs.role IS NOT NULL AND vs.role <> 'viewer'::public.vault_permission)
          )
      )
    )
  );

-- The policy's name was cut to Postgres's 63-character limit when it was created.
ALTER POLICY "Users can manage publication tags for own publications and acce" ON public.publication_tags
  USING (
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
  WITH CHECK (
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
  );

-- The researchers directory is for signed-in users. 20261128240000 now revokes anon by name, but
-- it was applied before that change, so production needs the revoke once.
REVOKE ALL ON FUNCTION public.get_researchers(text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_researchers(text, text, integer, integer) TO authenticated;
