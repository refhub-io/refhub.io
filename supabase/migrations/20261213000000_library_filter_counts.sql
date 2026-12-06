-- How many "all papers" entries match each of several sets of filter rules (#295, step 5): a smart
-- collection's count on the collections page, and the counts the rules dialog shows as you edit
-- (the whole set, and each rule's running narrowing). The library is built once
-- (library_entries(), 20261212000000_library_paging.sql) and each set counted over it, with the
-- rules list_library_papers() applies (paper_filter_matches).
--
-- p_filter_sets is a JSON array of rule arrays. The result is { counts, any }: counts holds each
-- set's count, in order; any counts the entries at least one set matches (the collections page's
-- "papers in a collection", where a paper in two collections counts once).
-- SECURITY INVOKER: row-level security decides what's readable, as for list_library_papers().
CREATE OR REPLACE FUNCTION public.library_filter_counts(p_filter_sets jsonb)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH entries AS MATERIALIZED (
    SELECT e.entry_id, e.paper, e.tag_ids, e.vault_ids FROM public.library_entries() AS e
  ),
  sets AS (
    SELECT s.rules, s.n
    FROM jsonb_array_elements(COALESCE(p_filter_sets, '[]'::jsonb)) WITH ORDINALITY AS s(rules, n)
  ),
  matches AS MATERIALIZED (
    SELECT sets.n, e.entry_id
    FROM sets CROSS JOIN entries AS e
    WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(sets.rules, '[]'::jsonb)) AS rule
                      WHERE NOT public.paper_filter_matches(e.paper, e.tag_ids, e.vault_ids, rule))
  )
  SELECT jsonb_build_object(
    'counts', COALESCE((SELECT jsonb_agg((SELECT count(*) FROM matches AS m WHERE m.n = sets.n) ORDER BY sets.n) FROM sets), '[]'::jsonb),
    'any', (SELECT count(DISTINCT m.entry_id) FROM matches AS m));
$$;

REVOKE ALL ON FUNCTION public.library_filter_counts(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.library_filter_counts(jsonb) TO authenticated;

-- library_tag_counts() takes rules too, so a smart collection's tag counts cover its own papers.
-- Without rules (the default) it counts over the whole library, as before.
DROP FUNCTION IF EXISTS public.library_tag_counts();
CREATE OR REPLACE FUNCTION public.library_tag_counts(p_filters jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT COALESCE(jsonb_object_agg(t.tag_id, t.n), '{}'::jsonb) FROM (
    SELECT tag_id, count(*) AS n
    FROM public.library_entries() AS e, unnest(e.tag_ids) AS tag_id
    WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_filters, '[]'::jsonb)) AS rule
                      WHERE NOT public.paper_filter_matches(e.paper, e.tag_ids, e.vault_ids, rule))
    GROUP BY tag_id) AS t;
$$;

REVOKE ALL ON FUNCTION public.library_tag_counts(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.library_tag_counts(jsonb) TO authenticated;
