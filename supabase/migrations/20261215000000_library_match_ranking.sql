-- library_match_candidates() (20261214000000_library_match_candidates.sql) ranked candidates by
-- DOI, then by shared title words and authors, then by id. Papers sharing only common words tie:
-- "scale paper 1" shares "scale" and "paper" with every other "scale paper N", so with hundreds of
-- them the identical paper could fall past the limit and the duplicate go unflagged (found adding
-- one in the browser, #295). Ties now break on an identical normalized title, then on every word in
-- common (short ones and numbers too), then on the closer title length.

CREATE OR REPLACE FUNCTION public.library_match_candidates(p_items jsonb, p_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH entries AS MATERIALIZED (
    SELECT e.entry_id, e.paper, e.is_library_record, e.tag_ids, e.vault_ids,
           public.doi_normalize(e.paper->>'doi') AS doi,
           public.biblio_normalize(e.paper->>'title') AS title,
           public.biblio_title_words(e.paper->>'title') AS words,
           public.biblio_last_names(e.paper->'authors') AS names
    FROM public.library_entries() AS e
  ),
  items AS MATERIALIZED (
    SELECT i.value->>'key' AS key,
           public.doi_normalize(i.value->>'doi') AS doi,
           public.biblio_normalize(i.value->>'title') AS title,
           public.biblio_title_words(i.value->>'title') AS words,
           public.biblio_last_names(i.value->'authors') AS names
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END) AS i
    WHERE i.value->>'key' IS NOT NULL
  ),
  ranked AS (
    SELECT it.key, e.entry_id,
           row_number() OVER (
             PARTITION BY it.key
             ORDER BY (it.doi <> '' AND it.doi = e.doi) DESC,
                      (it.title <> '' AND it.title = e.title) DESC,
                      cardinality(ARRAY(SELECT unnest(it.words) INTERSECT SELECT unnest(e.words)))
                        + cardinality(ARRAY(SELECT unnest(it.names) INTERSECT SELECT unnest(e.names))) DESC,
                      cardinality(ARRAY(SELECT unnest(string_to_array(it.title, ' ')) INTERSECT SELECT unnest(string_to_array(e.title, ' ')))) DESC,
                      abs(length(it.title) - length(e.title)),
                      e.entry_id) AS n
    FROM items AS it JOIN entries AS e
      ON (it.doi <> '' AND it.doi = e.doi) OR it.words && e.words OR it.names && e.names
  ),
  chosen AS (
    SELECT r.key, r.entry_id, r.n FROM ranked AS r WHERE r.n <= LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500)
  ),
  picked AS (
    SELECT DISTINCT e.* FROM entries AS e JOIN chosen AS c ON c.entry_id = e.entry_id
  )
  SELECT jsonb_build_object(
    'candidates', COALESCE((SELECT jsonb_object_agg(g.key, g.ids) FROM (
      SELECT c.key, jsonb_agg(c.entry_id ORDER BY c.n) AS ids FROM chosen AS c GROUP BY c.key) AS g), '{}'::jsonb),
    'papers', COALESCE((SELECT jsonb_agg(p.paper || jsonb_build_object('is_library_record', p.is_library_record)) FROM picked AS p), '[]'::jsonb),
    'tags', COALESCE((SELECT jsonb_object_agg(p.entry_id, to_jsonb(p.tag_ids)) FROM picked AS p), '{}'::jsonb),
    'vaults', COALESCE((SELECT jsonb_object_agg(p.entry_id, to_jsonb(p.vault_ids)) FROM picked AS p), '{}'::jsonb));
$$;
