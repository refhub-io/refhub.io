-- get_vault_meta() also returns how many papers the vault has and its latest change (#295, step 3).
-- With papers loaded a page at a time, the vault page can't count them or find the most recently
-- updated one itself. Same access as before: row-level security scopes both.
CREATE OR REPLACE FUNCTION public.get_vault_meta(p_vault_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'vault', (SELECT to_jsonb(v) FROM public.vaults AS v WHERE v.id = p_vault_id),
    'tags', COALESCE(
      (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.vault_id IS NULL, t.name, t.id)
       FROM public.tags AS t
       WHERE t.vault_id = p_vault_id OR (t.user_id = (SELECT auth.uid()) AND t.vault_id IS NULL)), '[]'::jsonb),
    'vault_shares', COALESCE(
      (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.created_at, s.id)
       FROM public.vault_shares AS s WHERE s.vault_id = p_vault_id), '[]'::jsonb),
    'paper_count', (SELECT count(*) FROM public.vault_publications AS vp WHERE vp.vault_id = p_vault_id),
    'last_update', (
      SELECT jsonb_build_object('updated_at', vp.updated_at, 'updated_by', COALESCE(vp.updated_by, vp.created_by))
      FROM public.vault_publications AS vp
      WHERE vp.vault_id = p_vault_id
      ORDER BY vp.updated_at DESC, vp.id
      LIMIT 1)
  );
$$;
