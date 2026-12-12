-- vaults' and vault_publications' row-level security, made cheap without changing who may do what
-- (#295 follow-up; the same treatment publication_tags got in 20261208000000).
--
-- vaults' "Users can view shared vaults" called user_can_access_vault() for every vault row a query
-- touched: a PL/pgSQL function with up to three lookups. Every policy that joins vaults paid it, so
-- reading a 2,000-paper library's copies spent most of its time there: counting the vaults you can
-- see took 48 ms, the copies you can see 96 ms. vault_publications' own policies ran a join of
-- vaults and vault_shares for each row.
--
-- Each condition depends only on the vault, so the vaults it allows are now worked out once per
-- query, by SECURITY DEFINER helpers whose conditions are the old policies' own:
-- - shared_vault_ids(): vaults with a share for you, by user id or (with no user yet) by email.
--   user_can_access_vault(id, 'viewer') granted exactly that beyond owners and public vaults, which
--   vaults' other two policies already allow; every role (owner, editor, viewer) counted.
-- - member_vault_ids(): vaults you own or have a share in by user id (vault_publications' read
--   policy never counted email-only shares). Public vaults stay a per-row check.
-- - editable_vault_ids(): unarchived vaults you own or have a non-viewer share in by user id.
--
-- The comparison in the PR checked, for every one of the scale data's 1,506 users and a signed-out
-- visitor, that the old and new policies allow exactly the same vaults, readable copies and
-- editable copies. test/sql/vault-policies.sql checks the rules.

-- Vaults with a share for you: by user id, or by email while the share has no user yet.
CREATE OR REPLACE FUNCTION public.shared_vault_ids()
RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(array_agg(DISTINCT s.vault_id), '{}')
  FROM public.vault_shares AS s
  WHERE s.shared_with_user_id = auth.uid()
     OR (s.shared_with_email = (SELECT u.email FROM auth.users AS u WHERE u.id = auth.uid()) AND s.shared_with_user_id IS NULL);
$$;

-- Vaults you own, or have a share in by user id.
CREATE OR REPLACE FUNCTION public.member_vault_ids()
RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(array_agg(DISTINCT x.id), '{}') FROM (
    SELECT v.id FROM public.vaults AS v WHERE v.user_id = auth.uid()
    UNION ALL
    SELECT s.vault_id FROM public.vault_shares AS s WHERE s.shared_with_user_id = auth.uid()
  ) AS x;
$$;

-- Unarchived vaults you own, or have an editor or owner share in by user id.
CREATE OR REPLACE FUNCTION public.editable_vault_ids()
RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(array_agg(DISTINCT v.id), '{}')
  FROM public.vaults AS v
  LEFT JOIN public.vault_shares AS s ON s.vault_id = v.id AND s.shared_with_user_id = auth.uid()
  WHERE v.archived_at IS NULL
    AND (v.user_id = auth.uid() OR (s.shared_with_user_id IS NOT NULL AND s.role <> 'viewer'));
$$;

REVOKE ALL ON FUNCTION public.shared_vault_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.member_vault_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.editable_vault_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shared_vault_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.member_vault_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.editable_vault_ids() TO authenticated;

-- The policies: same names, same commands and roles, each condition through its helper. The
-- cast makes each helper a single value, worked out once per query.
DROP POLICY "Users can view shared vaults" ON public.vaults;
CREATE POLICY "Users can view shared vaults" ON public.vaults FOR SELECT TO authenticated
  USING (id = ANY ((SELECT public.shared_vault_ids())::uuid[]));

DROP POLICY "Users can view vault publications in accessible vaults" ON public.vault_publications;
CREATE POLICY "Users can view vault publications in accessible vaults" ON public.vault_publications
  FOR SELECT TO authenticated
  USING (vault_id = ANY ((SELECT public.member_vault_ids())::uuid[])
         OR EXISTS (SELECT 1 FROM public.vaults AS v WHERE v.id = vault_publications.vault_id AND v.visibility = 'public'));

DROP POLICY "Users can manage vault publications in editable vaults" ON public.vault_publications;
CREATE POLICY "Users can manage vault publications in editable vaults" ON public.vault_publications
  FOR ALL TO authenticated
  USING (vault_id = ANY ((SELECT public.editable_vault_ids())::uuid[]))
  WITH CHECK (vault_id = ANY ((SELECT public.editable_vault_ids())::uuid[]));
