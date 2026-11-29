-- The researchers page, asked of the database (#275). It loaded every completed profile, which
-- PostgREST stops at 1,000 rows, then searched and sorted them in the browser.
--
-- get_researcher_stats() keeps its signature and results. It joined each user's vaults with all of
-- their papers before counting distinct ids, so a user with 9 vaults and 2,500 papers made 22,500
-- rows; it now counts vaults and papers separately. Sorting the directory by papers or vaults
-- needs the stats of every matching researcher, so this matters there.

CREATE OR REPLACE FUNCTION public.get_researcher_stats(p_user_ids uuid[])
RETURNS TABLE(user_id uuid, vault_count bigint, public_vault_count bigint, publication_count bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  WITH requested_users AS (
    SELECT r.user_id FROM unnest(p_user_ids) AS r(user_id) GROUP BY r.user_id
  ),
  vault_counts AS (
    SELECT v.user_id,
           count(*) AS vaults,
           count(*) FILTER (WHERE v.visibility = 'public') AS public_vaults
    FROM public.vaults AS v
    WHERE v.user_id = ANY (p_user_ids)
    GROUP BY v.user_id
  ),
  -- A researcher's papers: their canonical papers, and the papers in their vaults that have none.
  paper_counts AS (
    SELECT papers.user_id, count(*) AS papers
    FROM (
      SELECT p.user_id, p.id FROM public.publications AS p WHERE p.user_id = ANY (p_user_ids)
      UNION
      SELECT v.user_id, vp.id
      FROM public.vaults AS v
      JOIN public.vault_publications AS vp ON vp.vault_id = v.id
      WHERE v.user_id = ANY (p_user_ids) AND vp.original_publication_id IS NULL
    ) AS papers
    GROUP BY papers.user_id
  )
  SELECT r.user_id,
         COALESCE(vc.vaults, 0)::bigint,
         COALESCE(vc.public_vaults, 0)::bigint,
         COALESCE(pc.papers, 0)::bigint
  FROM requested_users AS r
  LEFT JOIN vault_counts AS vc ON vc.user_id = r.user_id
  LEFT JOIN paper_counts AS pc ON pc.user_id = r.user_id;
END;
$function$;

-- One page of the researchers directory: completed profiles matching the search (name, username
-- or bio, case-insensitively, as the page did), with their stats, sorted as the page sorted them:
-- 'joined' (newest first), 'name', 'publications' or 'vaults' (most first). Ties keep the newest
-- first, as the page's stable sort over a newest-first list did. `total` counts every match.
CREATE OR REPLACE FUNCTION public.get_researchers(
  p_search text DEFAULT NULL,
  p_sort text DEFAULT 'joined',
  p_limit integer DEFAULT 36,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  q text := NULLIF(lower(p_search), '');
  page_size integer := LEAST(GREATEST(COALESCE(p_limit, 36), 1), 200);
  skip_rows integer := GREATEST(COALESCE(p_offset, 0), 0);
  ids uuid[];
  result jsonb;
BEGIN
  ids := ARRAY(
    SELECT p.user_id FROM public.profiles AS p
    WHERE p.is_setup = true
      AND (q IS NULL
           OR strpos(lower(COALESCE(p.display_name, '')), q) > 0
           OR strpos(lower(COALESCE(p.username, '')), q) > 0
           OR strpos(lower(COALESCE(p.bio, '')), q) > 0));

  WITH cards AS (
    -- The columns clients can read (src/lib/profile.ts): never email.
    SELECT p.id, p.user_id, p.display_name, p.avatar_url, p.username, p.bio, p.github_url,
           p.linkedin_url, p.bluesky_url, p.is_setup, p.created_at, p.updated_at,
           s.vault_count, s.public_vault_count, s.publication_count,
           row_number() OVER (ORDER BY
             CASE WHEN p_sort = 'publications' THEN s.publication_count END DESC NULLS LAST,
             CASE WHEN p_sort = 'vaults' THEN s.vault_count END DESC NULLS LAST,
             CASE WHEN p_sort = 'name' THEN COALESCE(NULLIF(p.display_name, ''), NULLIF(p.username, ''), '') END ASC NULLS LAST,
             p.created_at DESC, p.user_id) AS ord
    FROM public.profiles AS p
    JOIN public.get_researcher_stats(ids) AS s ON s.user_id = p.user_id
    WHERE p.user_id = ANY (ids)
  )
  SELECT jsonb_build_object(
    'researchers', COALESCE((
      SELECT jsonb_agg(to_jsonb(c) - 'ord' ORDER BY c.ord)
      FROM cards AS c WHERE c.ord > skip_rows AND c.ord <= skip_rows + page_size), '[]'::jsonb),
    'total', cardinality(ids)
  ) INTO result;
  RETURN result;
END;
$$;

-- The directory is for signed-in users, as the page is. anon is revoked by name: Supabase grants
-- it EXECUTE on new functions directly, not only through PUBLIC.
REVOKE ALL ON FUNCTION public.get_researchers(text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_researchers(text, text, integer, integer) TO authenticated;
